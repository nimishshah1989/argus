import type { Sheet } from '@uptimo/shared/xlsx';
import type {
  DayBlock,
  FlowDayView,
  FlowMonth,
  FlowPersonMonth,
  FlowStat,
} from '@uptimo/domain/workflow';
import { levelOf, type HeatLevel } from '../../../ui/v2/domain/heat-matrix.js';
import { formatMinutes } from '../../../ui/v2/format.js';

/**
 * The Work Flow page's pure rules (ADR 0110): what the reply of `GET /analytics/work-flow` turns into on screen. The
 * server computes every figure; this file only lays them out. Rows come in name order, as the server sends them; the
 * page's Sort (`sort.ts`, Bhaven's review row 69) can put the most hours logged first.
 */
export type WorkFlowReply = FlowMonth & { readAt: string };

export const WORK_FLOW_PATH = '/analytics/work-flow';

/** Hours with one decimal, from minutes. */
export const hours = (min: number): string => (min / 60).toFixed(1);

/** A stat's middle value, or a dash when no row had a time. */
export const median = (stat: FlowStat): string =>
  stat.coverage.rows === 0 ? '—' : formatMinutes(stat.medianMin);

/** The issues first: what needs a look now, counted, so the page opens on where the trouble is. */
export function attention(flow: FlowMonth): {
  notStarted: number;
  paused: number;
  handback: number;
  slow: number;
} {
  return {
    notStarted: flow.now.notStarted.length,
    paused: flow.now.paused.length,
    handback: flow.now.handback.length,
    slow: flow.slowStarts.filter((s) => s.waitedMin >= 60).length,
  };
}

export type AnatomyPart = 'waitingToStart' | 'handsOn' | 'waiting' | 'handover' | 'other';
export const ANATOMY_PARTS: readonly AnatomyPart[] = [
  'waitingToStart',
  'handsOn',
  'waiting',
  'handover',
  'other',
];

/** Where an average breakdown's downtime went, as shares of the whole bar (they add up to 100). */
export function anatomyShares(flow: FlowMonth): { part: AnatomyPart; min: number; pct: number }[] {
  const a = flow.anatomy;
  const mins: Record<AnatomyPart, number> = {
    waitingToStart: a.waitingToStartMin,
    handsOn: a.handsOnMin,
    waiting: a.waitingMin,
    handover: a.handoverMin,
    other: a.otherMin,
  };
  const total = ANATOMY_PARTS.reduce((sum, p) => sum + mins[p], 0);
  if (total <= 0) return [];
  return ANATOMY_PARTS.filter((p) => mins[p] > 0).map((part) => ({
    part,
    min: mins[part],
    pct: (mins[part] / total) * 100,
  }));
}

export interface PeopleCell {
  date: string;
  workedMin: number;
  longMin: number;
  raisedWhileNothing: number;
  level: HeatLevel | null;
}

/** A full day on the old page's scale: the colour is full at 8 hours logged (Bhaven's review row 69). */
const FULL_DAY_MIN = 8 * 60;

/** How deep a day's colour is: by hours logged, full at 8 hours, so one month reads like the next. */
export const dayLevel = (workedMin: number): HeatLevel =>
  levelOf(Math.min(workedMin, FULL_DAY_MIN), 0, FULL_DAY_MIN);

/** People by day: one row per person (name order), one cell per date; a day with nothing logged has no level. */
export function peopleGrid(flow: FlowMonth): { person: FlowPersonMonth; cells: PeopleCell[] }[] {
  return flow.people.map((person) => {
    const byDate = new Map(person.days.map((d) => [d.date, d]));
    return {
      person,
      cells: flow.dates.map((date) => {
        const day = byDate.get(date);
        return {
          date,
          workedMin: day?.workedMin ?? 0,
          longMin: day?.longMin ?? 0,
          raisedWhileNothing: day?.raisedWhileNothing ?? 0,
          level: day && day.workedMin > 0 ? dayLevel(day.workedMin) : null,
        };
      }),
    };
  });
}

/** A block as a place on a 0-100 track. */
export interface DaySpan {
  kind: DayBlock['kind'];
  from: number;
  len: number;
  block: DayBlock;
}

/** A person's day blocks as positions on the track; `nothing` stays a plain gap and is not drawn as a bar. */
export function daySpans(day: FlowDayView, blocks: readonly DayBlock[]): DaySpan[] {
  const whole = day.minutes > 0 ? day.minutes : 1440;
  return blocks
    .filter((b) => b.kind !== 'nothing' && b.to > b.from)
    .map((block) => ({
      kind: block.kind,
      from: (block.from / whole) * 100,
      len: ((block.to - block.from) / whole) * 100,
      block,
    }));
}

/** Where on the day's track a breakdown was raised, 0-100. */
export const raisedAt = (day: FlowDayView, minute: number): number =>
  (minute / (day.minutes > 0 ? day.minutes : 1440)) * 100;

/** `HH:MM` of a minute of the plant day. */
export function clock(minute: number): string {
  const m = Math.max(0, Math.round(minute));
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** A person id to the name the page knows for it; the fixes table and the people grid both carry names. */
export function nameMap(flow: FlowMonth): Map<string, string> {
  const names = new Map<string, string>();
  for (const p of flow.people) names.set(p.personId, p.name);
  for (const r of flow.fixes.rows) names.set(r.personId, r.name);
  for (const p of flow.day?.people ?? []) names.set(p.personId, p.name);
  return names;
}

/** Breakdowns by weekday and hour: the five-step tint of each cell against the busiest one. */
export function hourLevels(flow: FlowMonth): (HeatLevel | null)[][] {
  const max = Math.max(0, ...flow.byHour.grid.flat());
  return flow.byHour.grid.map((row) => row.map((n) => (n > 0 ? levelOf(n, 0, max) : null)));
}

/** The month as an Excel workbook: people by day, and the breakdowns raised, with exact minutes. */
export interface SheetWords {
  peopleSheet: string;
  raisedSheet: string;
  people: string[];
  raised: string[];
}

export function workbook(flow: FlowMonth, heads: SheetWords): Sheet[] {
  const people: Sheet = {
    name: heads.peopleSheet,
    rows: [
      [...heads.people, ...flow.dates],
      ...peopleGrid(flow).map(({ person, cells }) => [
        person.name,
        Math.round(person.workedMin),
        person.jobs,
        ...cells.map((c) => Math.round(c.workedMin)),
      ]),
    ],
  };
  const raised: Sheet = {
    name: heads.raisedSheet,
    rows: [
      heads.raised,
      ...flow.raised.map((r) => [
        r.ref,
        r.place,
        r.date,
        clock(r.minute),
        r.responseMin ?? '',
        r.busy,
        r.nothingLogged,
        r.active,
      ]),
    ],
  };
  return [people, raised];
}

/** A shift as bands on the day's 0-100 track; a shift that crosses midnight is two bands, evening and morning. */
export function shiftBands(
  shifts: readonly { code: string; name: string; starts_at: string; ends_at: string }[],
): { key: string; name: string; from: number; len: number }[] {
  const minute = (hhmm: string) => {
    const [h = '0', m = '0'] = hhmm.split(':');
    return Number(h) * 60 + Number(m);
  };
  const pct = (min: number) => (min / 1440) * 100;
  return shifts.flatMap((s) => {
    const a = minute(s.starts_at);
    const b = minute(s.ends_at);
    if (b > a) return [{ key: s.code, name: s.name, from: pct(a), len: pct(b - a) }];
    return [
      { key: `${s.code}-late`, name: s.name, from: pct(a), len: pct(1440 - a) },
      { key: `${s.code}-early`, name: s.name, from: 0, len: pct(b) },
    ].filter((band) => band.len > 0);
  });
}

/** Day by day: breakdowns raised (bars) against hours logged (line), one point per plant date. */
export function dailyCombo(flow: FlowMonth): { date: string; raised: number; loggedMin: number }[] {
  const raised = new Map<string, number>();
  for (const r of flow.raised) raised.set(r.date, (raised.get(r.date) ?? 0) + 1);
  const logged = new Map<string, number>();
  for (const p of flow.people)
    for (const d of p.days) logged.set(d.date, (logged.get(d.date) ?? 0) + d.workedMin);
  return flow.dates.map((date) => ({
    date,
    raised: raised.get(date) ?? 0,
    loggedMin: logged.get(date) ?? 0,
  }));
}
