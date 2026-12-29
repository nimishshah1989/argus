import type { PmOccurrenceReply } from '@uptimo/shared';
import type { TableSheet } from '@uptimo/shared/xlsx-table';

/**
 * The year's PM plan as one Excel table (Bhaven's review PM25/PM26): one row per machine, the biggest machine
 * category first (as the Machines register lists them, row 32), every PM of the year on that machine's row as
 * planned date, due date and status. Dates still ahead are tentative: past the machine's last stored date the plan's
 * frequency fills the rest of the year, marked "Tentative", so the planning department sees the whole year at its
 * start. Nothing is written: the plant still agrees each date with production as it comes up.
 */

export type YearPlanWords = {
  /** The document title with the year, e.g. "Preventive maintenance plan 2027". */
  title: string;
  /** "DOC. NO. CE-MTN-F-02". */
  docLine: string;
  /** The tentative note and the day it was made. */
  note: string;
  machine: string;
  category: string;
  job: string;
  tolerance: string;
  planned: (n: number) => string;
  due: (n: number) => string;
  status: (n: number) => string;
  stage: (stage: PmOccurrenceReply['stage'], job?: string) => string;
  tentative: string;
  /** The tab's name. */
  sheet: string;
};

export type YearPlanMachine = { id: string; code: string; category: string | null };

/**
 * A PM on the calendar that no stored date holds: a PM job closed or open without one, or, for a machine with no live
 * date, its plan's next due (printed as tentative).
 */
export type YearPlanOther = {
  machineId: string;
  machineCode: string;
  title: string;
  plannedOn: string;
  toleranceDays: number;
  /** done: a closed job; open: a job being worked; tentative: the plan's next due. */
  kind: 'done' | 'open' | 'tentative';
  /** The plan's frequency in days, where the calendar gives one. */
  intervalDays?: number | undefined;
};

type Input = {
  items: readonly PmOccurrenceReply[];
  others?: readonly YearPlanOther[];
  machines: readonly YearPlanMachine[];
  year: number;
  today: string;
};

type Visit = { plannedOn: string; dueOn: string; status: string };
type Line = {
  code: string;
  category: string;
  jobs: Set<string>;
  tolerance: number;
  visits: Visit[];
};

const DAY_MS = 86_400_000;
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** Add days to a plant day, in UTC so no clock change moves it. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** A plant day as the plant's papers write it: 05-Jan-2027. */
export function paperDay(day: string): string {
  return `${day.slice(8, 10)}-${MONTHS[Number(day.slice(5, 7)) - 1] ?? ''}-${day.slice(0, 4)}`;
}

const kept = (item: PmOccurrenceReply) => item.state !== 'cancelled';

/** A Sunday moves to the Monday after it: the plant plans PMs Monday to Saturday. */
const workingDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).getUTCDay() === 0 ? addDays(day, 1) : day;

type Seed = Pick<PmOccurrenceReply, 'machineId' | 'machineCode' | 'planTitle' | 'toleranceDays'> & {
  plannedOn: string;
  every: number | null;
};

/** Where each machine's frequency counts on from: its plan's next due or open job if no date is live, else its last date. */
function seedsOf(input: Input): Seed[] {
  const seeds = new Map<string, Seed>();
  for (const item of input.items.filter(kept)) {
    const now = seeds.get(item.machineId);
    if (!now || item.plannedOn > now.plannedOn)
      seeds.set(item.machineId, { ...item, every: item.intervalDays });
  }
  for (const other of input.others ?? [])
    if (other.kind !== 'done')
      seeds.set(other.machineId, {
        ...other,
        planTitle: other.title,
        every: other.intervalDays ?? null,
      });
  return [...seeds.values()];
}

/** Each machine's tentative dates after its seed, by its plan's frequency, from today to the year's end. */
function projected(input: Input, words: YearPlanWords) {
  const end = `${input.year}-12-31`;
  const from = input.today > `${input.year}-01-01` ? input.today : `${input.year}-01-01`;
  return seedsOf(input).flatMap((seed) => {
    const out = [];
    const { every } = seed;
    if (!every) return [];
    for (let day = addDays(seed.plannedOn, every); day <= end; day = addDays(day, every)) {
      const plannedOn = workingDay(day);
      if (plannedOn >= from && plannedOn <= end)
        out.push({ item: { ...seed, plannedOn, targetOn: day }, status: words.tentative });
    }
    return out;
  });
}

function othersOf(input: Input, words: YearPlanWords) {
  return (input.others ?? [])
    .filter((other) => other.plannedOn.startsWith(`${input.year}-`))
    .map((other) => ({
      item: {
        machineId: other.machineId,
        machineCode: other.machineCode,
        planTitle: other.title,
        plannedOn: other.plannedOn,
        toleranceDays: other.toleranceDays,
        targetOn: null,
      },
      status:
        other.kind === 'tentative'
          ? words.tentative
          : words.stage(other.kind === 'done' ? 'done' : 'in_progress'),
    }));
}

function linesOf(input: Input, words: YearPlanWords): Line[] {
  const inYear = (day: string) => day.startsWith(`${input.year}-`);
  const stored = input.items
    .filter((item) => kept(item) && inYear(item.plannedOn))
    .map((item) => ({ item, status: words.stage(item.stage, item.ticket?.status) }));
  const all = [...stored, ...projected(input, words), ...othersOf(input, words)].sort((a, b) =>
    a.item.plannedOn.localeCompare(b.item.plannedOn),
  );
  const category = new Map(input.machines.map((m) => [m.id, m.category ?? '']));
  const lines = new Map<string, Line>();
  for (const { item, status } of all) {
    const line = lines.get(item.machineId) ?? {
      code: item.machineCode,
      category: category.get(item.machineId) ?? '',
      jobs: new Set<string>(),
      tolerance: item.toleranceDays,
      visits: [],
    };
    line.jobs.add(item.planTitle);
    line.visits.push({ plannedOn: item.plannedOn, dueOn: item.targetOn ?? item.plannedOn, status });
    lines.set(item.machineId, line);
  }
  return [...lines.values()];
}

/** Biggest category first (by its machines on the plan), then category name, then machine code with numbers in order. */
function ordered(lines: Line[]): Line[] {
  const size = new Map<string, number>();
  for (const line of lines) size.set(line.category, (size.get(line.category) ?? 0) + 1);
  return [...lines].sort(
    (a, b) =>
      (size.get(b.category) ?? 0) - (size.get(a.category) ?? 0) ||
      a.category.localeCompare(b.category) ||
      a.code.localeCompare(b.code, 'en', { numeric: true }),
  );
}

/** The year's plan as one table sheet. `items` may reach back before the year: only the year's dates are printed. */
export function yearPlanSheet(input: Input, words: YearPlanWords): TableSheet {
  const lines = ordered(linesOf(input, words));
  const most = Math.max(1, ...lines.map((line) => line.visits.length));
  const header = [words.machine, words.category, words.job, words.tolerance];
  for (let n = 1; n <= most; n += 1) header.push(words.planned(n), words.due(n), words.status(n));
  const rows = lines.map((line) => [
    line.code,
    line.category,
    [...line.jobs].join(' / '),
    line.tolerance,
    ...line.visits.flatMap((v) => [paperDay(v.plannedOn), paperDay(v.dueOn), v.status]),
  ]);
  return {
    name: words.sheet,
    title: [words.title, words.docLine, words.note].filter(Boolean),
    header,
    rows,
  };
}
