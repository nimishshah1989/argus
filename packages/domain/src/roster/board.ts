import {
  STANDARD_HOURS,
  natural,
  type Placement,
  type PositionCategory,
  type RosterBoard,
  type RosterMachine,
  type RosterPerson,
  type RosterPosition,
} from './types.js';

const minutes = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

export interface ShiftSpan {
  code: string;
  /** Minutes after the first shift starts. */
  start: number;
  length: number;
  /** False for a shift outside the rotation, such as the General shift (Bhaven's review row 67). */
  rotates: boolean;
}

/** The shifts the roster turns through, in board order: every shift but the ones marked as not rotating. */
export const rotatingSpans = (spans: readonly ShiftSpan[]): ShiftSpan[] =>
  spans.filter((s) => s.rotates);

/** Each shift on one line that starts when the first shift starts (Cosmos: 0, 480, 960, each 510 long). */
export function shiftSpans(board: Pick<RosterBoard, 'shifts'>): ShiftSpan[] {
  const first = board.shifts[0] ? minutes(board.shifts[0].startsAt) : 0;
  return board.shifts.map((s) => ({
    code: s.code,
    start: (minutes(s.startsAt) - first + 1440) % 1440,
    length: (minutes(s.endsAt) - minutes(s.startsAt) + 1440) % 1440 || 1440,
    rotates: s.rotates !== false,
  }));
}

/** How long two rotating shifts in a row overlap: the handover (Cosmos: 30 minutes). A General shift hands over to nobody. */
export function handoverMinutes(all: readonly ShiftSpan[]): number {
  const spans = rotatingSpans(all);
  let least = Infinity;
  for (let i = 0; i + 1 < spans.length; i++)
    least = Math.min(least, spans[i]!.start + spans[i]!.length - spans[i + 1]!.start);
  return Number.isFinite(least) ? Math.max(0, least) : 0;
}

export interface BoardIndex {
  board: RosterBoard;
  spans: ShiftSpan[];
  axis: number;
  handover: number;
  person: ReadonlyMap<string, RosterPerson>;
  machine: ReadonlyMap<string, RosterMachine>;
  position: ReadonlyMap<string, RosterPosition>;
  /** Placements of one position in one shift, in lane order. */
  at(positionId: string, shiftCode: string): readonly Placement[];
  /** Every placement of one person. */
  of(personId: string): readonly Placement[];
  /** On how many active positions the person stands in that shift. */
  shiftUse(personId: string, shiftCode: string): number;
}

const NONE: readonly Placement[] = [];

export function indexBoard(board: RosterBoard, placements = board.placements): BoardIndex {
  const position = new Map(board.positions.map((p) => [p.id, p]));
  const cell = new Map<string, Placement[]>();
  const mine = new Map<string, Placement[]>();
  const use = new Map<string, number>();
  for (const p of placements) {
    const pos = position.get(p.positionId);
    if (!pos) continue;
    const key = `${p.positionId}|${p.shiftCode}`;
    cell.set(key, [...(cell.get(key) ?? []), p]);
    mine.set(p.personId, [...(mine.get(p.personId) ?? []), p]);
    if (pos.active) {
      const k = `${p.personId}|${p.shiftCode}`;
      use.set(k, (use.get(k) ?? 0) + 1);
    }
  }
  const spans = shiftSpans(board);
  return {
    board: placements === board.placements ? board : { ...board, placements },
    spans,
    axis: Math.max(0, ...spans.map((s) => s.start + s.length)),
    handover: handoverMinutes(spans),
    person: new Map(board.people.map((p) => [p.id, p])),
    machine: new Map(board.machines.map((m) => [m.id, m])),
    position,
    at: (positionId, shiftCode) => cell.get(`${positionId}|${shiftCode}`) ?? NONE,
    of: (personId) => mine.get(personId) ?? NONE,
    shiftUse: (personId, shiftCode) => use.get(`${personId}|${shiftCode}`) ?? 0,
  };
}

export const required = (p: RosterPosition, shiftCode: string): number =>
  p.active ? (p.required[shiftCode] ?? 0) : 0;

/** The group a position is matched by; a staff post has none. */
export const groupOf = (ix: BoardIndex, p: RosterPosition): string =>
  p.category === 'staff'
    ? ''
    : (p.machineGroup ?? ix.machine.get(p.machineId ?? '')?.category ?? '');

export interface Bar {
  shiftCode: string;
  /** Lane within the shift: 0 is the first required head. */
  lane: number;
  personId: string | null;
  start: number;
  end: number;
  /** Planned hours of a person's bar; 0 for a vacancy. */
  hours: number;
  /** The line of the timeline the bar is drawn on. */
  row: number;
}

/**
 * One position as bars on the day's line. A person who is still on the machine when the next shift starts pushes
 * the next person of the same lane back to when they finish (a 12h shift is followed by a 12h shift), and a vacancy
 * ends where a later person takes over.
 */
export function positionBars(ix: BoardIndex, p: RosterPosition): { bars: Bar[]; rows: number } {
  const lanesEnd: number[] = [];
  const out: Bar[] = [];
  ix.spans.forEach((span, order) => {
    const placed = ix.at(p.id, span.code).filter((x) => ix.person.has(x.personId));
    const open = p.active ? Math.max(0, (p.required[span.code] ?? 0) - placed.length) : 0;
    for (let lane = 0; lane < placed.length + open; lane++) {
      const before = lanesEnd[lane];
      const start = before !== undefined && before > span.start + ix.handover ? before : span.start;
      const one = placed[lane];
      if (one) {
        const hours = one.hours ?? STANDARD_HOURS;
        const end = start + (hours === STANDARD_HOURS ? span.length : hours * 60);
        out.push({
          shiftCode: span.code,
          lane,
          personId: one.personId,
          start,
          end,
          hours,
          row: order,
        });
        lanesEnd[lane] = end;
      } else {
        out.push({
          shiftCode: span.code,
          lane,
          personId: null,
          start,
          end: start + span.length,
          hours: 0,
          row: order,
        });
        lanesEnd[lane] = start;
      }
    }
  });
  const orderOf = new Map(ix.spans.map((s, i) => [s.code, i]));
  for (const b of out) {
    if (b.personId !== null) continue;
    const later = out
      .filter((x) => x.personId !== null && x.lane === b.lane && orderOf.get(x.shiftCode)! > b.row)
      .sort((a, c) => a.start - c.start)[0];
    if (later) b.end = Math.min(b.end, later.start);
    b.end = Math.min(b.end, ix.axis);
    if (b.end <= b.start) b.end = Math.min(b.start + 60, ix.axis);
  }
  out.sort((a, b) => a.start - b.start || a.row - b.row);
  const rowEnd: number[] = [];
  for (const b of out) {
    let r = 0;
    while (rowEnd[r] !== undefined && b.start < rowEnd[r]! - ix.handover) r++;
    b.row = r;
    rowEnd[r] = b.end;
  }
  return { bars: out, rows: Math.max(1, rowEnd.length) };
}

/** A vacancy counts once it is longer than an hour. */
const isVacancy = (b: Bar): boolean => b.personId === null && b.end - b.start > 60;

export const vacancies = (ix: BoardIndex, p: RosterPosition, shiftCode: string): number =>
  p.active
    ? positionBars(ix, p).bars.filter((b) => b.shiftCode === shiftCode && isVacancy(b)).length
    : 0;

export interface Hours {
  need: number;
  planned: number;
  vacant: number;
  covered: number;
}

/** Hours to cover against hours planned, over the active positions of the given categories (operators by default). */
export function hoursOf(
  ix: BoardIndex,
  positions: readonly RosterPosition[],
  categories: readonly PositionCategory[] = ['operator'],
): Hours {
  let need = 0;
  let planned = 0;
  let vacant = 0;
  for (const p of positions) {
    if (!p.active || !categories.includes(p.category)) continue;
    for (const s of ix.spans) need += (p.required[s.code] ?? 0) * STANDARD_HOURS;
    for (const b of positionBars(ix, p).bars) {
      if (b.personId !== null) planned += b.hours;
      else if (isVacancy(b)) vacant += Math.min(STANDARD_HOURS, (b.end - b.start) / 60);
    }
  }
  return { need, planned, vacant, covered: need ? Math.max(0, need - vacant) : 0 };
}

export const coveredPercent = (h: Hours): number =>
  h.need ? Math.round((h.covered / h.need) * 100) : 0;

export interface ShiftCount {
  shiftCode: string;
  need: number;
  placed: number;
  vacant: number;
  over: number;
}

export function shiftCounts(ix: BoardIndex, positions: readonly RosterPosition[]): ShiftCount[] {
  return ix.spans.map((s) => {
    const row = { shiftCode: s.code, need: 0, placed: 0, vacant: 0, over: 0 };
    for (const p of positions) {
      if (!p.active) continue;
      const placed = ix.at(p.id, s.code).length;
      const need = p.required[s.code] ?? 0;
      row.need += need;
      row.placed += placed;
      row.vacant += vacancies(ix, p, s.code);
      row.over += Math.max(0, placed - need);
    }
    return row;
  });
}

/** The cells of the board, in natural order. */
export const cellsOf = (board: Pick<RosterBoard, 'positions'>): string[] =>
  [...new Set(board.positions.map((p) => p.cell))].sort(natural);
