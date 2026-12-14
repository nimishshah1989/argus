import type { PoolClient } from 'pg';
import { namesInReportText, spareKey, suggestMatches } from '@uptimo/domain';
import type { Spare, SpareQueueReply } from '@uptimo/shared';
import { refuse, type AuthContext } from '../../kernel/index.js';
import { audit } from '../ops/index.js';
import { reportsForInsights } from '../tickets/index.js';
import type { Outcome } from './lines.js';
import * as repo from './repo.js';
import { spareView } from './view.js';

const QUEUE_LIMIT = 500;
const UNKNOWN = refuse(404, 'not_found', 'Unknown spare', 'id');

/** How many old reports carry each spelling, by its key. The reports hold names typed before there was a list. */
async function reportSpellings(
  tx: PoolClient,
): Promise<Map<string, { count: number; spelling: string }>> {
  const found = new Map<string, { count: number; spelling: string }>();
  for (const report of await reportsForInsights(tx)) {
    for (const name of namesInReportText(report.spare_used as string | null)) {
      const key = spareKey(name);
      if (key === '') continue;
      const entry = found.get(key) ?? { count: 0, spelling: name };
      entry.count += 1;
      found.set(key, entry);
    }
  }
  return found;
}

/** The typed names that wait, each with the spares of the master it may be. A person decides (ADR 0090, point 5). */
export async function queue(tx: PoolClient): Promise<SpareQueueReply> {
  const pending = await repo.listSpares(tx, { q: '', filter: 'pending', limit: QUEUE_LIMIT });
  const master = await repo.listSpares(tx, { q: '', filter: 'all', limit: 20_000 });
  const byId = new Map(master.map((spare) => [spare.id, spare]));
  const lines = await repo.lineCountsBySpare(
    tx,
    pending.map((spare) => spare.id),
  );
  const reports = await reportSpellings(tx);
  return {
    names: pending.map((spare) => ({
      spare: spareView(spare),
      lines: lines.get(spare.id) ?? 0,
      reports: reports.get(spareKey(spare.name))?.count ?? 0,
      suggestions: suggestMatches(spare.name, master).map((hit) => {
        const target = byId.get(hit.id) as repo.SpareRow;
        return { id: hit.id, code: target.code, name: target.name, score: hit.score };
      }),
    })),
  };
}

/**
 * Puts every spelling of the old reports that no spare carries into the queue, as a name that waits. It writes names
 * only: an old report has no quantity, so no line is made from it (ADR 0090, point 6). Safe to run again.
 */
export async function collectReportNames(
  tx: PoolClient,
  tenantId: string,
  apply: boolean,
): Promise<{ spellings: number; known: number; added: number }> {
  const reports = await reportSpellings(tx);
  const all = await repo.sparesByCode(tx);
  const carried = new Set<string>();
  for (const spare of all.values()) {
    if (!spare.active) continue;
    for (const name of [spare.name, spare.code, ...spare.aliases]) carried.add(spareKey(name));
  }
  let added = 0;
  let serial = 0;
  for (const [key, entry] of reports) {
    if (carried.has(key)) continue;
    added += 1;
    if (!apply) continue;
    for (;;) {
      serial += 1;
      const code = `OLD-${String(serial).padStart(4, '0')}`;
      if (all.has(code.toLowerCase())) continue;
      const id = await repo.insertSpare(tx, {
        tenantId,
        code,
        name: entry.spelling.slice(0, 200),
        unit: 'nos',
        minQty: null,
        pending: true,
      });
      if (id) break;
    }
  }
  return { spellings: reports.size, known: reports.size - added, added };
}

/** "It is this one": the lines move, the spelling becomes another spelling of the target, the name is switched off. */
export async function mergeName(
  tx: PoolClient,
  ctx: AuthContext,
  spareId: string,
  intoSpareId: string,
): Promise<Outcome<Spare>> {
  // Locked in id order, so two merges that name each other cannot wait on each other.
  for (const id of [spareId, intoSpareId].sort()) await repo.spareById(tx, id, true);
  const from = await repo.spareById(tx, spareId);
  const into = await repo.spareById(tx, intoSpareId);
  if (!from || !into) return { refusal: UNKNOWN };
  if (!from.pending || !from.active)
    return { refusal: refuse(409, 'conflict', 'This name no longer waits to be matched', 'id') };
  if (!into.active || into.id === from.id)
    return {
      refusal: refuse(422, 'validation', 'Choose a spare that is in the list', 'intoSpareId'),
    };
  const moved = await repo.moveLines(tx, from.id, into.id);
  await repo.updateSpare(tx, into.id, { aliases: [...into.aliases, from.name, ...from.aliases] });
  await repo.updateSpare(tx, from.id, { active: false, pending: false, mergedIntoId: into.id });
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'spare.name.merge',
    entity: 'spare',
    entityId: from.id,
    before: { name: from.name },
    after: { intoSpareId: into.id, lines: moved },
  });
  return { ok: spareView((await repo.spareById(tx, into.id)) as repo.SpareRow) };
}

/** "It is new": the name joins the list under the code the storekeeper gives it. */
export async function acceptName(
  tx: PoolClient,
  ctx: AuthContext,
  spareId: string,
  body: { code: string; name?: string | undefined },
): Promise<Outcome<Spare>> {
  const spare = await repo.spareById(tx, spareId, true);
  if (!spare) return { refusal: UNKNOWN };
  if (!spare.pending || !spare.active)
    return { refusal: refuse(409, 'conflict', 'This name no longer waits to be matched', 'id') };
  if (await repo.codeTaken(tx, body.code, spare.id))
    return {
      refusal: refuse(409, 'conflict', `Another spare already has the code ${body.code}`, 'code'),
    };
  await repo.updateSpare(tx, spare.id, { code: body.code, name: body.name, pending: false });
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'spare.name.accept',
    entity: 'spare',
    entityId: spare.id,
    before: { code: spare.code, name: spare.name },
    after: { code: body.code, name: body.name ?? spare.name },
  });
  return { ok: spareView((await repo.spareById(tx, spare.id)) as repo.SpareRow) };
}
