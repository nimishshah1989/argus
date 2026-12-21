import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { shortBy, stockNow } from '@uptimo/domain';
import type { SpareLine, SpareLineAdd } from '@uptimo/shared';
import { refuse, type AuthContext, type Refusal } from '../../kernel/index.js';
import { audit } from '../ops/index.js';
import { ticketFactsByIds } from '../tickets/index.js';
import * as repo from './repo.js';
import { lineView } from './view.js';

export type Outcome<T> = { ok: T } | { refusal: Refusal };

const NO_TICKET = refuse(404, 'not_found', 'Unknown ticket', 'id');

/** The ticket a line hangs off must be this plant's and not cancelled; a closed one still takes a forgotten spare. */
export async function ticketProblem(
  tx: PoolClient,
  tenantId: string,
  ticketId: string,
  write: boolean,
): Promise<Refusal | null> {
  const [ticket] = await ticketFactsByIds(tx, tenantId, [ticketId]);
  if (!ticket) return NO_TICKET;
  if (write && ticket.status === 'cancelled')
    return refuse(409, 'conflict', 'This ticket was cancelled, so it takes no spares', 'id');
  return null;
}

/**
 * The spare a typed name means: the spare that already carries that spelling, else a new name that waits for the
 * storekeeper (ADR 0090, point 5). The job is never held up for a missing master entry.
 */
async function spareForTypedName(
  tx: PoolClient,
  tenantId: string,
  typed: string,
): Promise<repo.SpareRow> {
  const known = await repo.spareBySpelling(tx, typed);
  if (known) return known;
  // Two jobs typing the same new name at once must end on one waiting name: look again once the plant's lock is held.
  await repo.lockSpareNames(tx, tenantId);
  const made = await repo.spareBySpelling(tx, typed);
  if (made) return made;
  for (;;) {
    const code = `TYPED-${randomUUID().slice(0, 8).toUpperCase()}`;
    const id = await repo.insertSpare(tx, {
      tenantId,
      code,
      name: typed,
      unit: 'nos',
      minQty: null,
      pending: true,
    });
    if (id) return (await repo.spareById(tx, id)) as repo.SpareRow;
  }
}

const OTHER_TICKET = refuse(409, 'conflict', 'This line belongs to another ticket', 'id');
const NOT_LISTED = refuse(404, 'not_found', 'This spare is not in the list', 'spareId');

/** The spare the line names, its row held so two lines cannot both take the last piece; undefined when not listed. */
async function lockedSpare(
  tx: PoolClient,
  tenantId: string,
  body: SpareLineAdd,
): Promise<repo.SpareRow | undefined> {
  const id = body.spareId ?? (await spareForTypedName(tx, tenantId, body.typedName as string)).id;
  const spare = await repo.spareById(tx, id, true);
  return spare?.active ? spare : undefined;
}

/** Stock cannot go below zero without a reason (ADR 0090, point 4). An unknown stock has nothing to guard. */
function stockRefusal(spare: repo.SpareRow, body: SpareLineAdd): Refusal | null {
  const now = stockNow(spare.fileQty, spare.used);
  if (shortBy(now, body.qty) === 0 || body.overrideReason) return null;
  return refuse(
    409,
    'conflict',
    `Only ${Math.max(0, now as number)} ${spare.unit} of ${spare.name} in stock by the last stock file. Give a reason to use ${body.qty}.`,
    'overrideReason',
  );
}

/** The same line sent again (a retry on a bad network) is answered with the line already written. */
async function sentBefore(
  tx: PoolClient,
  ticketId: string,
  id: string | undefined,
): Promise<Outcome<SpareLine> | null> {
  const again = id ? await repo.lineById(tx, id) : undefined;
  if (!again) return null;
  return again.ticketId === ticketId ? { ok: lineView(again) } : { refusal: OTHER_TICKET };
}

/**
 * A resend is looked for twice. First before anything is written or locked, so a resend of a typed name the
 * storekeeper has since renamed makes no second waiting name. Then again with the spare held, so a resend that
 * overlaps the first try waits for it and finds its line.
 */

/** One spare used on one job. Refused when it would take a known stock below zero and no reason is given. */
export async function addLine(
  tx: PoolClient,
  ctx: AuthContext,
  ticketId: string,
  body: SpareLineAdd,
): Promise<Outcome<SpareLine>> {
  const problem = await ticketProblem(tx, ctx.tenantId, ticketId, true);
  if (problem) return { refusal: problem };
  const already = await sentBefore(tx, ticketId, body.id);
  if (already) return already;
  const spare = await lockedSpare(tx, ctx.tenantId, body);
  const before = await sentBefore(tx, ticketId, body.id);
  if (before) return before;
  if (!spare) return { refusal: NOT_LISTED };
  const short = stockRefusal(spare, body);
  if (short) return { refusal: short };
  const now = stockNow(spare.fileQty, spare.used);
  // A reason sent with a line that fits is not kept: the column says "this line went below the stock".
  const overrideReason = shortBy(now, body.qty) > 0 ? (body.overrideReason ?? null) : null;
  const id = await repo.insertLine(tx, {
    id: body.id ?? null,
    tenantId: ctx.tenantId,
    spareId: spare.id,
    ticketId,
    qty: body.qty,
    unitCost: spare.unitCost,
    personId: ctx.personId,
    overrideReason,
  });
  const line = id ? await repo.lineById(tx, id) : undefined;
  if (!line) return { refusal: refuse(409, 'conflict', 'This line could not be written', 'id') };
  if (overrideReason)
    await audit.record(tx, {
      tenantId: ctx.tenantId,
      loginId: ctx.loginId,
      supportGrantId: ctx.supportGrantId,
      action: 'spare.line.override',
      entity: 'spare_issue',
      entityId: line.id,
      before: { stockNow: now },
      after: { qty: body.qty, reason: overrideReason, spareId: spare.id },
    });
  return { ok: lineView(line) };
}

/** Withdraws a line entered by mistake. One the stores were already sent is theirs to correct in SAP. */
export async function voidLine(
  tx: PoolClient,
  ctx: AuthContext,
  lineId: string,
): Promise<Outcome<SpareLine>> {
  const line = await repo.lineById(tx, lineId, true);
  if (!line) return { refusal: refuse(404, 'not_found', 'Unknown spare line', 'id') };
  if (line.voidedAt) return { ok: lineView(line) };
  if (line.exportedAt)
    return {
      refusal: refuse(
        409,
        'conflict',
        'This line already went to the stores in a consumption file. Ask the stores to correct it in SAP.',
        'id',
      ),
    };
  await repo.voidLine(tx, lineId);
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'spare.line.void',
    entity: 'spare_issue',
    entityId: lineId,
    before: { qty: line.qty, spareId: line.spareId, ticketId: line.ticketId },
    after: null,
  });
  return { ok: lineView((await repo.lineById(tx, lineId)) as repo.LineRow) };
}
