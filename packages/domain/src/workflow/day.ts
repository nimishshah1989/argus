import { plantDayStart } from '../business-hours.js';
import { LONG_STRETCH_MIN, type FlowEvent, type FlowStretch } from './types.js';

/**
 * One person's plant day, midnight to midnight, as a row of blocks that never overlap and always add up to the whole
 * day (1,440 minutes in a zone with no clock change). It is built minute by minute from what was recorded:
 *
 * - `work`: a work stretch of theirs was running. If two of their stretches overlap, the one started later owns the
 *   minutes, and the doubled minutes are reported in `overlapMin` instead of being counted twice.
 * - `long`: the part of a stretch beyond four hours, which may never have been stopped. Shown apart, not as work.
 * - `paused`: they paused a job (their stretch ended with a pause) and that job had not been resumed yet, while
 *   nothing else of theirs was running. The reason is the one typed at the pause. It says the job waited, not what
 *   the person did meanwhile.
 * - `nothing`: nothing was logged. A break, a meeting, work done without the app or time off shift look the same,
 *   so this is a gap, never "idle", and it is never filled in.
 * - `ahead`: later than `now`. It has not happened yet.
 */
export type DayBlockKind = 'work' | 'long' | 'paused' | 'nothing' | 'ahead';

export interface DayBlock {
  kind: DayBlockKind;
  /** Minutes from the day's midnight; `to` is exclusive. */
  from: number;
  to: number;
  /** The ticket worked on, or the paused job; null for `nothing` and `ahead`. */
  ticketId: string | null;
  /** A paused block's reason code; null when none was typed, and for every other kind. */
  reason: string | null;
  /** The stretch behind a `work` or `long` block is still running. */
  running: boolean;
}

export interface DayTotals {
  workedMin: number;
  longMin: number;
  pausedMin: number;
  nothingMin: number;
  aheadMin: number;
  /** Minutes where two of the person's stretches ran at once; they are counted once, under the later stretch. */
  overlapMin: number;
  /** Different tickets with work logged in the day. */
  tickets: number;
  /** Of those, the ones where somebody else also logged work (a crew job), on any day. */
  crewTickets: number;
}

export interface PersonDay {
  personId: string;
  /** The plant date, `YYYY-MM-DD`. */
  date: string;
  /** The day's real length in minutes: 1,440, except on a day the plant's clocks change. */
  minutes: number;
  blocks: DayBlock[];
  totals: DayTotals;
  /** First and last minute with work logged; null on a day with none. "Nothing logged" is judged inside this span. */
  span: { from: number; to: number } | null;
}

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/** The instants a plant date starts and ends in the plant's zone. */
export function dayBounds(date: string, timeZone: string): { start: number; end: number } {
  const start = plantDayStart(date, timeZone).getTime();
  const next = new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
  return { start, end: plantDayStart(next, timeZone).getTime() };
}

/** Each ticket's pauses as windows: from the pause to the next resume, close or cancel; open while it still waits. */
export function pauseWindows(
  events: readonly FlowEvent[],
): Map<string, { from: number; to: number | null; reason: string | null }[]> {
  const sorted = [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const windows = new Map<string, { from: number; to: number | null; reason: string | null }[]>();
  for (const event of sorted) {
    const list = windows.get(event.ticketId) ?? [];
    const open = list.at(-1)?.to === null ? list.at(-1)! : null;
    if (event.type === 'pause') {
      if (!open) list.push({ from: Date.parse(event.at), to: null, reason: event.reason });
    } else if (open && event.type !== 'transfer' && event.type !== 'restore') {
      open.to = Date.parse(event.at);
    }
    windows.set(event.ticketId, list);
  }
  return windows;
}

type Slot = {
  kind: DayBlockKind;
  ticketId: string | null;
  reason: string | null;
  running: boolean;
};

const EMPTY: Slot = { kind: 'nothing', ticketId: null, reason: null, running: false };
const AHEAD: Slot = { kind: 'ahead', ticketId: null, reason: null, running: false };

const sameSlot = (a: Slot, b: Slot): boolean =>
  a.kind === b.kind &&
  a.ticketId === b.ticketId &&
  a.reason === b.reason &&
  a.running === b.running;

type Frame = {
  start: number;
  end: number;
  minutes: number;
  now: number;
  nowMinute: number;
  /** The minute of the day an instant falls in, kept inside the day. */
  minuteOf: (instant: number) => number;
};

function frameOf(date: string, timeZone: string, nowIso: string): Frame {
  const { start, end } = dayBounds(date, timeZone);
  const minutes = Math.round((end - start) / MINUTE_MS);
  const minuteOf = (instant: number): number =>
    Math.min(minutes, Math.max(0, Math.floor((instant - start) / MINUTE_MS)));
  const now = Date.parse(nowIso);
  return { start, end, minutes, now, nowMinute: minuteOf(now), minuteOf };
}

/** A job this person paused, until it was resumed: only where nothing else is known about those minutes. */
function paintPauses(
  slots: Slot[],
  frame: Frame,
  mine: readonly FlowStretch[],
  events: readonly FlowEvent[],
): void {
  const windows = pauseWindows(events);
  for (const stretch of mine) {
    if (stretch.endReason !== 'pause' || stretch.endedAt === null) continue;
    const pausedAt = Date.parse(stretch.endedAt);
    const window = (windows.get(stretch.ticketId) ?? []).find(
      (w) => Math.abs(w.from - pausedAt) < MINUTE_MS,
    );
    if (!window) continue;
    const to = frame.minuteOf(Math.min(window.to ?? frame.now, frame.now));
    const slot: Slot = {
      kind: 'paused',
      ticketId: stretch.ticketId,
      reason: window.reason,
      running: false,
    };
    for (let m = frame.minuteOf(pausedAt); m < to; m++) if (slots[m] === EMPTY) slots[m] = slot;
  }
}

/** One stretch laid over the day; answers the minutes it took from another stretch, or null if it missed the day. */
function paintStretch(slots: Slot[], frame: Frame, stretch: FlowStretch): number | null {
  const startedAt = Date.parse(stretch.startedAt);
  const running = stretch.endedAt === null;
  const endedAt = running ? frame.now : Date.parse(stretch.endedAt!);
  if (!(endedAt > startedAt) || endedAt <= frame.start || startedAt >= frame.end) return null;
  const longFrom = startedAt + LONG_STRETCH_MIN * MINUTE_MS;
  const work: Slot = { kind: 'work', ticketId: stretch.ticketId, reason: null, running };
  const long: Slot = { ...work, kind: 'long' };
  const from = frame.minuteOf(startedAt);
  const to = Math.min(frame.minuteOf(endedAt), frame.nowMinute);
  if (to <= from) return null;
  let overlap = 0;
  for (let m = from; m < to; m++) {
    const was = slots[m]!.kind;
    if (was === 'work' || was === 'long') overlap++;
    slots[m] = frame.start + m * MINUTE_MS >= longFrom ? long : work;
  }
  return overlap;
}

/** Runs of the same slot, as blocks that tile the day. */
function blocksOf(slots: readonly Slot[]): DayBlock[] {
  const blocks: DayBlock[] = [];
  slots.forEach((slot, m) => {
    const last = blocks.at(-1);
    if (last && sameSlot(last, slot)) last.to = m + 1;
    else blocks.push({ ...slot, from: m, to: m + 1 });
  });
  return blocks;
}

/**
 * The day of one person. `stretches` may hold other people's rows and other days: only this person's count, clipped
 * to the day. `crew` names the tickets somebody else also worked on.
 */
export function personDay(input: {
  personId: string;
  date: string;
  timeZone: string;
  now: string;
  stretches: readonly FlowStretch[];
  events: readonly FlowEvent[];
  crew?: ReadonlySet<string>;
}): PersonDay {
  const frame = frameOf(input.date, input.timeZone, input.now);
  const slots: Slot[] = Array.from({ length: frame.minutes }, (_, i) =>
    i < frame.nowMinute ? EMPTY : AHEAD,
  );
  const mine = input.stretches
    .filter((s) => s.personId === input.personId)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  paintPauses(slots, frame, mine, input.events);
  let overlapMin = 0;
  const worked = new Set<string>();
  for (const stretch of mine) {
    const overlap = paintStretch(slots, frame, stretch);
    if (overlap === null) continue;
    overlapMin += overlap;
    worked.add(stretch.ticketId);
  }
  const blocks = blocksOf(slots);
  const of = (kind: DayBlockKind): number =>
    blocks.filter((b) => b.kind === kind).reduce((total, b) => total + (b.to - b.from), 0);
  const logged = blocks.filter((b) => b.kind === 'work' || b.kind === 'long');
  return {
    personId: input.personId,
    date: input.date,
    minutes: frame.minutes,
    blocks,
    totals: {
      workedMin: of('work'),
      longMin: of('long'),
      pausedMin: of('paused'),
      nothingMin: of('nothing'),
      aheadMin: of('ahead'),
      overlapMin,
      tickets: worked.size,
      crewTickets: [...worked].filter((id) => input.crew?.has(id)).length,
    },
    span: logged.length ? { from: logged[0]!.from, to: logged.at(-1)!.to } : null,
  };
}

/** The tickets more than one person logged work on, over every stretch given. */
export function crewTickets(stretches: readonly FlowStretch[]): Set<string> {
  const people = new Map<string, Set<string>>();
  for (const stretch of stretches) {
    const set = people.get(stretch.ticketId) ?? new Set<string>();
    set.add(stretch.personId);
    people.set(stretch.ticketId, set);
  }
  return new Set([...people].filter(([, set]) => set.size > 1).map(([id]) => id));
}
