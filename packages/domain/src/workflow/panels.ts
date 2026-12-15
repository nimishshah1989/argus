import type { Built } from './built.js';
import type {
  FlowAnatomy,
  FlowMonth,
  FlowNow,
  FlowPauseReason,
  FlowRaised,
  FlowRaisedGroup,
  FlowSlowStart,
  FlowStat,
} from './month-types.js';
import type { FlowEvent, FlowInput, FlowTicket } from './types.js';

const MINUTE_MS = 60_000;
const SLOWEST = 10;
const CATEGORIES = 8;

const round1 = (value: number): number => Math.round(value * 10) / 10;

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return round1(sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2);
}

/** Average, median and the slowest tenth of the rows that had a value, out of `of` rows that could have. */
export function stat(values: readonly number[], of: number): FlowStat {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    avgMin: sorted.length ? round1(sorted.reduce((a, b) => a + b, 0) / sorted.length) : null,
    medianMin: median(sorted),
    p90Min: sorted.length ? sorted[Math.max(0, Math.ceil(0.9 * sorted.length) - 1)]! : null,
    coverage: { rows: sorted.length, of },
  };
}

/** Where the downtime goes: the average closed breakdown with a downtime recorded, split by what the ticket stored. */
export function anatomyOf(closed: readonly FlowTicket[]): FlowAnatomy {
  const withDown = closed.filter((t) => (t.downtimeMin ?? 0) > 0);
  const total = (pick: (t: FlowTicket) => number | null): number =>
    withDown.reduce((sum, t) => sum + (pick(t) ?? 0), 0);
  const per = (value: number): number => (withDown.length ? round1(value / withDown.length) : 0);
  const down = total((t) => t.downtimeMin);
  const start = total((t) => t.responseMin);
  const hands = total((t) => t.activeMin);
  const wait = total((t) => t.waitMin);
  const handover = total((t) => t.handoverWaitMin);
  return {
    coverage: { rows: withDown.length, of: closed.length },
    downMin: per(down),
    waitingToStartMin: per(start),
    handsOnMin: per(hands),
    waitingMin: per(wait),
    handoverMin: per(handover),
    otherMin: per(Math.max(0, down - start - hands - wait - handover)),
  };
}

export function raisedGroups(raised: readonly FlowRaised[]): FlowMonth['raisedGroups'] {
  const group = (rows: readonly FlowRaised[]): FlowRaisedGroup => ({
    breakdowns: rows.length,
    medianResponseMin: median(
      rows.map((r) => r.responseMin).filter((v): v is number => v !== null),
    ),
  });
  return {
    nothingLogged: group(raised.filter((r) => r.nothingLogged > 0)),
    allBusy: group(raised.filter((r) => r.nothingLogged === 0 && r.busy + r.unclear > 0)),
    nobody: group(raised.filter((r) => r.active === 0)),
  };
}

const weekdayOf = (date: string): number => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

/** When complaints come (weekday by hour), and the average number of people with work logged in each hour. */
export function byHourOf(raised: readonly FlowRaised[], ground: Built): FlowMonth['byHour'] {
  const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const r of raised) grid[weekdayOf(r.date)]![Math.min(23, Math.floor(r.minute / 60))]!++;
  const people = Array<number>(24).fill(0);
  const dates = new Set<string>();
  for (const days of ground.days.values())
    for (const one of days.values()) {
      dates.add(one.date);
      const hours = new Set<number>();
      for (const block of one.blocks.filter((b) => b.kind === 'work'))
        for (let h = Math.floor(block.from / 60); h <= Math.floor((block.to - 1) / 60); h++)
          hours.add(Math.min(23, h));
      for (const h of hours) people[h]!++;
    }
  return { grid, peopleLogging: people.map((n) => (dates.size ? round1(n / dates.size) : 0)) };
}

/** Who fixes what: the month's breakdowns each person logged work on, by machine category (the eight largest). */
export function fixesOf(
  counted: readonly FlowTicket[],
  input: FlowInput,
  ground: Built,
): FlowMonth['fixes'] {
  const categoryOf = new Map(counted.map((t) => [t.id, t.category ?? '']));
  const size = new Map<string, number>();
  for (const category of categoryOf.values()) size.set(category, (size.get(category) ?? 0) + 1);
  const fixed = new Map<string, Map<string, number>>();
  const seen = new Set<string>();
  for (const stretch of input.stretches) {
    const category = categoryOf.get(stretch.ticketId);
    const key = `${stretch.personId}|${stretch.ticketId}`;
    if (category === undefined || seen.has(key)) continue;
    seen.add(key);
    const row = fixed.get(stretch.personId) ?? new Map<string, number>();
    row.set(category, (row.get(category) ?? 0) + 1);
    fixed.set(stretch.personId, row);
  }
  const categories = [...size]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, CATEGORIES)
    .map(([category]) => category);
  return {
    categories,
    rows: [...fixed.keys()].sort(ground.byName).map((personId) => ({
      personId,
      name: ground.nameOf(personId),
      counts: categories.map((c) => fixed.get(personId)!.get(c) ?? 0),
      total: [...fixed.get(personId)!.values()].reduce((a, b) => a + b, 0),
    })),
  };
}

/** The month's pauses by the reason code typed, and the jobs that were paused or handed over at all. */
export function pausesOf(
  counted: readonly FlowTicket[],
  events: readonly FlowEvent[],
  waitReasons: FlowInput['waitReasons'],
): {
  reasons: FlowPauseReason[];
  pauses: number;
  pausedJobs: number;
  handedOver: number;
} {
  const ids = new Set(counted.map((t) => t.id));
  const labels = new Map(waitReasons.map((r) => [r.code, r.label]));
  const reasons = new Map<string, { pauses: number; jobs: Set<string> }>();
  const handed = new Set(counted.filter((t) => t.transfers > 0).map((t) => t.id));
  const paused = new Set<string>();
  for (const event of events.filter((e) => ids.has(e.ticketId))) {
    if (event.type === 'transfer') handed.add(event.ticketId);
    if (event.type !== 'pause') continue;
    paused.add(event.ticketId);
    const code = event.reason?.trim() ?? '';
    const row = reasons.get(code) ?? { pauses: 0, jobs: new Set<string>() };
    row.pauses++;
    row.jobs.add(event.ticketId);
    reasons.set(code, row);
  }
  const rows = [...reasons].map(([code, row]) => ({
    code,
    label: labels.get(code) ?? code,
    pauses: row.pauses,
    jobs: row.jobs.size,
  }));
  return {
    reasons: rows.sort((a, b) => b.pauses - a.pauses || a.label.localeCompare(b.label)),
    pauses: rows.reduce((total, row) => total + row.pauses, 0),
    pausedJobs: paused.size,
    handedOver: handed.size,
  };
}

/** Anything raised and not started yet, then the ten slowest starts of the month. */
export function slowStartsOf(counted: readonly FlowTicket[], ground: Built): FlowSlowStart[] {
  const brief = (t: FlowTicket) => ({
    ticketId: t.id,
    ref: t.ref,
    place: t.place,
    raisedAt: t.reportedAt,
  });
  const waiting = counted
    .filter((t) => t.status === 'open' && !ground.startedBy.has(t.id))
    .map((t) => ({
      ...brief(t),
      waitedMin: Math.max(0, Math.round((ground.now - Date.parse(t.reportedAt)) / MINUTE_MS)),
      started: false,
      startedByPersonId: null,
    }));
  const slowest = counted
    .filter((t) => t.responseMin !== null)
    .sort((a, b) => b.responseMin! - a.responseMin! || a.ref.localeCompare(b.ref))
    .slice(0, SLOWEST)
    .map((t) => ({
      ...brief(t),
      waitedMin: t.responseMin!,
      started: true,
      startedByPersonId: ground.startedBy.get(t.id) ?? null,
    }));
  return [...waiting, ...slowest];
}

/** Right now: who is on what, what is paused and why, what waits for production's sign-off, what nobody has started. */
export function nowOf(input: FlowInput): FlowNow {
  const open = input.stretches.filter((s) => s.endedAt === null);
  const brief = (t: FlowTicket) => ({ ticketId: t.id, ref: t.ref, place: t.place });
  const working = input.tickets
    .filter((t) => t.status === 'working')
    .map((t) => {
      const mine = open.filter((s) => s.ticketId === t.id);
      const since = mine.map((s) => s.startedAt).sort()[0] ?? t.reportedAt;
      return { ...brief(t), personIds: [...new Set(mine.map((s) => s.personId))], since };
    });
  const paused = input.tickets
    .filter((t) => t.status === 'waiting')
    .map((t) => ({
      ...brief(t),
      reason: t.waitReason,
      since: t.waitSince,
      assignedToPersonId: t.assignedToPersonId,
    }));
  return {
    working,
    paused,
    handback: input.tickets
      .filter((t) => t.handbackSince !== null)
      .map((t) => ({ ...brief(t), since: t.handbackSince! })),
    notStarted: input.tickets
      .filter((t) => t.status === 'open' && t.kind === 'stopped' && t.live && !t.planned)
      .map((t) => ({ ...brief(t), since: t.reportedAt })),
  };
}
