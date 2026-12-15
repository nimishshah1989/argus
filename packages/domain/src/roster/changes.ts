import { indexBoard, type BoardIndex } from './board.js';
import { mayShare, placementKey, type Placement, type RosterBoard } from './types.js';

type Where = Pick<Placement, 'positionId' | 'shiftCode' | 'personId'>;

/** One edit of the board. `replace` swaps every placement of the given cells (all cells when none are named). */
export type RosterChange =
  | ({ op: 'place'; hours?: number | null } & Where)
  | ({ op: 'remove' } & Where)
  | ({ op: 'hours'; hours: number | null } & Where)
  | { op: 'replace'; placements: readonly Placement[]; cells?: readonly string[] };

export const CHANGE_PROBLEMS = [
  'unknown_position',
  'unknown_person',
  'unknown_shift',
  'position_off',
  'person_left',
  'already_there',
  'not_there',
  'double_booked',
  'board_changed',
] as const;
export type ChangeProblem = (typeof CHANGE_PROBLEMS)[number];

export interface ChangeRefusal {
  problem: ChangeProblem;
  /** The change that was refused, by its place in the list; -1 for the board as a whole. */
  at: number;
  personId?: string;
  positionId?: string;
  shiftCode?: string;
}

export type ChangeResult =
  | {
      ok: true;
      placements: Placement[];
      /** Changes that put the board back, to send as they are. */ undo: RosterChange[];
    }
  | { ok: false; refusals: ChangeRefusal[] };

/** A short mark of a set of placements, whatever their order: two boards with the same mark hold the same plan. */
export function fingerprint(placements: readonly Placement[]): string {
  const lines = placements.map((p) => `${placementKey(p)}|${p.hours ?? ''}`).sort();
  let h = 0x811c9dc5;
  for (const ch of lines.join('\n')) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  return `${lines.length}-${h.toString(16).padStart(8, '0')}`;
}

function doubleBooked(board: RosterBoard, placements: readonly Placement[]): ChangeRefusal[] {
  const ix = indexBoard(board, placements);
  const seen = new Map<string, Placement[]>();
  for (const p of placements) {
    const key = `${p.personId}|${p.shiftCode}`;
    seen.set(key, [...(seen.get(key) ?? []), p]);
  }
  const out: ChangeRefusal[] = [];
  for (const list of seen.values()) {
    const person = ix.person.get(list[0]!.personId);
    if (!person || list.length < 2) continue;
    const positions = list.map((p) => ix.position.get(p.positionId)!);
    if (
      !mayShare(
        person,
        positions,
        list.map((p) => p.hours),
      )
    )
      out.push({
        problem: 'double_booked',
        at: -1,
        personId: person.id,
        shiftCode: list[0]!.shiftCode,
      });
  }
  return out;
}

interface Draft {
  ix: BoardIndex;
  shifts: Set<string>;
  now: Placement[];
  undo: RosterChange[];
  refusals: ChangeRefusal[];
}

const whereOf = (p: Where): Where => ({
  personId: p.personId,
  positionId: p.positionId,
  shiftCode: p.shiftCode,
});

function known(d: Draft, p: Where, at: number): boolean {
  const where = { at, ...whereOf(p) };
  if (!d.ix.position.has(p.positionId)) d.refusals.push({ problem: 'unknown_position', ...where });
  else if (!d.ix.person.has(p.personId)) d.refusals.push({ problem: 'unknown_person', ...where });
  else if (!d.shifts.has(p.shiftCode)) d.refusals.push({ problem: 'unknown_shift', ...where });
  else return true;
  return false;
}

/** A new placement needs a position that is switched on and a person who still works here. */
function open(d: Draft, p: Where, at: number): boolean {
  if (!known(d, p, at)) return false;
  const where = { at, ...whereOf(p) };
  if (!d.ix.position.get(p.positionId)!.active)
    d.refusals.push({ problem: 'position_off', ...where });
  else if (!d.ix.person.get(p.personId)!.active)
    d.refusals.push({ problem: 'person_left', ...where });
  else return true;
  return false;
}

function replace(d: Draft, c: Extract<RosterChange, { op: 'replace' }>, at: number): void {
  const cells = c.cells?.length ? new Set(c.cells) : null;
  const inScope = (p: Placement) =>
    !cells || cells.has(d.ix.position.get(p.positionId)?.cell ?? '');
  if (!c.placements.every((p) => open(d, p, at))) return;
  const twice = c.placements.find(
    (p, i) => c.placements.findIndex((x) => placementKey(x) === placementKey(p)) < i,
  );
  if (twice) return void d.refusals.push({ problem: 'already_there', at, ...whereOf(twice) });
  d.undo.unshift({
    op: 'replace',
    placements: d.now.filter(inScope),
    ...(c.cells ? { cells: c.cells } : {}),
  });
  d.now = [...d.now.filter((p) => !inScope(p)), ...c.placements.filter(inScope)];
}

function edit(d: Draft, c: Exclude<RosterChange, { op: 'replace' }>, at: number): void {
  if (!(c.op === 'place' ? open(d, c, at) : known(d, c, at))) return;
  const { positionId, shiftCode, personId } = c;
  const where = { positionId, shiftCode, personId };
  const refuse = (problem: ChangeProblem) => d.refusals.push({ problem, at, ...where });
  const i = d.now.findIndex((p) => placementKey(p) === placementKey(c));
  if (c.op === 'place') {
    if (i >= 0) return void refuse('already_there');
    d.now.push({ ...where, hours: c.hours ?? null });
    d.undo.unshift({ op: 'remove', ...where });
    return;
  }
  if (i < 0) return void refuse('not_there');
  const was = d.now[i]!;
  if (c.op === 'remove') {
    d.undo.unshift({ op: 'place', ...was });
    d.now.splice(i, 1);
  } else {
    d.undo.unshift({ op: 'hours', ...where, hours: was.hours });
    d.now[i] = { ...was, hours: c.hours };
  }
}

/**
 * Applies edits in order to a copy of the board's placements. All or nothing: one refusal and the board stays as it
 * was. `expect` is the fingerprint the edits were made against; when the board has moved on, nothing is applied.
 * A double booking is refused only when these edits made it: one the board already had does not block other work.
 */
export function applyChanges(
  board: RosterBoard,
  changes: readonly RosterChange[],
  expect?: string,
): ChangeResult {
  if (expect !== undefined && expect !== fingerprint(board.placements))
    return { ok: false, refusals: [{ problem: 'board_changed', at: -1 }] };
  const d: Draft = {
    ix: indexBoard(board),
    shifts: new Set(board.shifts.map((s) => s.code)),
    now: [...board.placements],
    undo: [],
    refusals: [],
  };
  changes.forEach((c, at) => (c.op === 'replace' ? replace(d, c, at) : edit(d, c, at)));
  if (!d.refusals.length) {
    const key = (r: ChangeRefusal) => `${r.personId}|${r.shiftCode}`;
    const before = new Set(doubleBooked(board, board.placements).map(key));
    d.refusals.push(...doubleBooked(board, d.now).filter((r) => !before.has(key(r))));
  }
  return d.refusals.length
    ? { ok: false, refusals: d.refusals }
    : { ok: true, placements: d.now, undo: d.undo };
}
