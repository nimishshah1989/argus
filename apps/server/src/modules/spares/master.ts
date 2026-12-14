import type { PoolClient } from 'pg';
import type { Spare } from '@uptimo/shared';
import { refuse, type AuthContext } from '../../kernel/index.js';
import { audit } from '../ops/index.js';
import type { Outcome } from './lines.js';
import * as repo from './repo.js';
import { spareView } from './view.js';

const codeTaken = (code: string) =>
  refuse(409, 'conflict', `Another spare already has the code ${code}`, 'code');

/** A spelling belongs to one spare: the picker must never offer two parts for one typed name. */
export const spellingTaken = (owner: { code: string; spelling: string }, field = 'name') =>
  refuse(409, 'conflict', `"${owner.spelling}" already belongs to the spare ${owner.code}`, field);

/** A spare added by hand, for a plant with no stock file yet or a part the file does not carry. */
export async function createSpare(
  tx: PoolClient,
  ctx: AuthContext,
  body: { code: string; name: string; unit: string; minQty: number | null },
): Promise<Outcome<Spare>> {
  await repo.lockSpareNames(tx, ctx.tenantId);
  const owner = await repo.spellingOwner(tx, [body.name], null);
  if (owner) return { refusal: spellingTaken(owner) };
  const taken = await repo.codeTaken(tx, body.code, null);
  const id = taken
    ? null
    : await repo.insertSpare(tx, { tenantId: ctx.tenantId, ...body, pending: false });
  if (!id) return { refusal: codeTaken(body.code) };
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'spare.create',
    entity: 'spare',
    entityId: id,
    before: null,
    after: body,
  });
  return { ok: spareView((await repo.spareById(tx, id)) as repo.SpareRow) };
}

export interface SparePatch {
  name?: string | undefined;
  nameGu?: string | null | undefined;
  nameHi?: string | null | undefined;
  unit?: string | undefined;
  minQty?: number | null | undefined;
  aliases?: string[] | undefined;
  active?: boolean | undefined;
}

/** Changes what a person may change by hand. The code and the stock figure come from the stock file, not from here. */
export async function patchSpare(
  tx: PoolClient,
  ctx: AuthContext,
  spareId: string,
  body: SparePatch,
): Promise<Outcome<Spare>> {
  await repo.lockSpareNames(tx, ctx.tenantId);
  const before = await repo.spareById(tx, spareId, true);
  if (!before) return { refusal: refuse(404, 'not_found', 'Unknown spare', 'id') };
  const spellings = [...(body.aliases ?? []), ...(body.name ? [body.name] : [])];
  const owner =
    spellings.length > 0 ? await repo.spellingOwner(tx, spellings, before.id) : undefined;
  if (owner) return { refusal: spellingTaken(owner, 'aliases') };
  await repo.updateSpare(tx, before.id, { ...body });
  const was = before as unknown as Record<string, unknown>;
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'spare.update',
    entity: 'spare',
    entityId: before.id,
    before: Object.fromEntries(Object.keys(body).map((key) => [key, was[key]])),
    after: body,
  });
  return { ok: spareView((await repo.spareById(tx, before.id)) as repo.SpareRow) };
}
