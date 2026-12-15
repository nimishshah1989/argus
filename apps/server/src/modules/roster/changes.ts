import type { PoolClient } from 'pg';
import {
  applyChanges,
  fingerprint,
  placementKey,
  type ChangeRefusal,
  type Placement,
  type RosterChange,
} from '@uptimo/domain/roster';
import type { PlannerChangesReply } from '@uptimo/shared';
import { audit } from '../ops/index.js';
import { loadBoard, type LoadedBoard } from './board.js';
import {
  deletePlacements,
  insertPlacements,
  lockBoard,
  setPlacementHours,
  type StoredPlacement,
} from './repo.js';

type Db = Pick<PoolClient, 'query'>;

export interface Actor {
  tenantId: string;
  loginId: string;
  supportGrantId?: string | null;
}

/** Writes the difference between the stored placements and the ones wanted: removals first, so no row trips the
 * double-booking trigger on the way to a board that is itself fine. */
async function writeDifference(
  tx: Db,
  tenantId: string,
  stored: readonly StoredPlacement[],
  wanted: readonly Placement[],
): Promise<{ added: number; removed: number; hoursChanged: number }> {
  const had = new Map(stored.map((p) => [placementKey(p), p]));
  const keep = new Set(wanted.map(placementKey));
  const gone = stored.filter((p) => !keep.has(placementKey(p)));
  await deletePlacements(
    tx,
    tenantId,
    gone.map((p) => p.id),
  );
  let hoursChanged = 0;
  for (const p of wanted) {
    const old = had.get(placementKey(p));
    if (!old || old.hours === p.hours) continue;
    await setPlacementHours(tx, tenantId, old.id, p.hours);
    hoursChanged++;
  }
  const fresh = wanted.filter((p) => !had.has(placementKey(p)));
  await insertPlacements(tx, tenantId, fresh);
  return { added: fresh.length, removed: gone.length, hoursChanged };
}

export interface ChangeRequest {
  changes: readonly RosterChange[];
  expect?: string;
  /** What the audit line is filed under: `roster.edit`, `roster.smart_plan`, `roster.load_plan` .. */
  reason: string;
  /** Placements a loaded plan had to leave out. */
  leftOut?: number;
  /** For the audit line of a loaded plan. */
  planId?: string;
}

/**
 * One change of the board, all or nothing: the board is read under the plant's planner lock, the domain applies the
 * edits and names every refusal, and only then is the difference written. The database's own double-booking rule
 * stays underneath as the last word.
 */
export async function changeBoard(
  tx: Db,
  actor: Actor,
  request: ChangeRequest,
  loaded?: LoadedBoard,
): Promise<PlannerChangesReply> {
  if (!loaded) await lockBoard(tx, actor.tenantId);
  const now = loaded ?? (await loadBoard(tx, actor.tenantId));
  const result = applyChanges(now.board, request.changes, request.expect);
  if (!result.ok) return { applied: false, refusals: result.refusals.map(refusalOf) };
  const counts = await writeDifference(tx, actor.tenantId, now.placements, result.placements);
  const mark = fingerprint(result.placements);
  await audit.record(tx, {
    tenantId: actor.tenantId,
    loginId: actor.loginId,
    supportGrantId: actor.supportGrantId,
    action: `roster.${request.reason}`,
    entity: 'placement',
    entityId: request.planId ?? null,
    before: { fingerprint: now.fingerprint, placements: now.placements.length },
    after: { fingerprint: mark, placements: result.placements.length, ...counts },
  });
  return {
    applied: true,
    fingerprint: mark,
    undo: { changes: result.undo.map(wireChange), expect: mark },
    leftOut: request.leftOut ?? 0,
  };
}

const refusalOf = (r: ChangeRefusal) => ({
  problem: r.problem,
  at: r.at,
  ...(r.personId ? { personId: r.personId } : {}),
  ...(r.positionId ? { positionId: r.positionId } : {}),
  ...(r.shiftCode ? { shiftCode: r.shiftCode } : {}),
});

const wirePlacement = ({ positionId, shiftCode, personId, hours }: Placement) => ({
  positionId,
  shiftCode,
  personId,
  hours,
});

/** A change as the contract carries it: no row ids, and arrays the reply may own. */
function wireChange(c: RosterChange) {
  if (c.op === 'replace')
    return {
      op: c.op,
      placements: c.placements.map(wirePlacement),
      ...(c.cells ? { cells: [...c.cells] } : {}),
    };
  const where = { positionId: c.positionId, shiftCode: c.shiftCode, personId: c.personId };
  if (c.op === 'remove') return { op: c.op, ...where };
  return { op: c.op, ...where, hours: c.hours ?? null };
}
