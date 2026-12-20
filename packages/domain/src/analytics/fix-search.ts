import {
  buildIndex,
  groupsOf,
  hitsOf,
  QUERY_ROW,
  similarCases,
  termsOf,
  type FixHit,
} from './fix-finder.js';
import { OTHER_PROBLEM, problemGroupOf } from './problem-groups.js';
import { sourcedReports } from './rows.js';
import type { EngineData, ReportRow } from './types.js';

/** One past breakdown the Desk's Fix Finder shows: its ticket, machine, words, spares, who and hours, and how it matched. */
export interface FixSearchCase {
  readonly ticketId: string;
  readonly machineId: string;
  readonly machineCode: string;
  readonly date: string;
  readonly problem: string;
  readonly action: string;
  readonly spares: string;
  readonly doneBy: string;
  readonly hours: number;
  /** 0 to 100. */
  readonly match: number;
  /** This machine, another machine of its type (category), or another machine of the plant. */
  readonly where: 'this-machine' | 'same-type' | 'other';
}

export interface FixSearch {
  readonly query: string;
  readonly machineId: string | null;
  /** Every case the page keeps, this machine's first, then its type's, then the rest; best match then newest inside each. */
  readonly cases: readonly FixSearchCase[];
}

const WHERE_ORDER = { 'this-machine': 0, 'same-type': 1, other: 2 } as const;
/** The Desk's list: enough to scroll on a phone, never the whole log. */
const SEARCH_LIMIT = 40;

/** The spares each breakdown's report names, by ticket: the list when there is one, else the one-line field. */
function sparesByTicket(data: EngineData): Map<string, string> {
  const out = new Map<string, string>();
  for (const { ticket, report } of sourcedReports(data)) {
    const named = report.spares ?? (report.spareUsed ? [report.spareUsed] : []);
    if (named.length > 0) out.set(ticket.id, named.join(', '));
  }
  return out;
}

/**
 * The Desk's Fix Finder (Bhaven's review row 86): the same score as the figure above (stems, synonyms, typos,
 * rarity, the problem group) for whatever the technician types, and the chosen machine's own history first. With a
 * machine and no words, that machine's breakdowns, newest first. Without either, nothing.
 */
export function searchFixes(
  data: EngineData,
  ask: { query: string; machineId?: string | null },
): FixSearch {
  const query = ask.query.trim();
  const machineId = ask.machineId ?? null;
  const index = buildIndex(data);
  const spares = sparesByTicket(data);
  const category = new Map(data.machines.map((machine) => [machine.id, machine.category]));
  const own = machineId === null ? null : (category.get(machineId) ?? null);
  const whereOf = (id: string): FixSearchCase['where'] =>
    id === machineId
      ? 'this-machine'
      : own !== null && category.get(id) === own
        ? 'same-type'
        : 'other';
  let hits: FixHit[];
  if (query === '') {
    hits =
      machineId === null
        ? []
        : index.cases
            .filter((entry) => entry.machineId === machineId)
            .map((entry) => ({ entry, score: 1 }))
            .sort((left, right) => right.entry.date.localeCompare(left.entry.date));
  } else {
    const row = { ...QUERY_ROW, problem: query } as ReportRow;
    const group = problemGroupOf(row, {}, groupsOf(data));
    hits = similarCases(
      hitsOf(index, termsOf(query, index), group === OTHER_PROBLEM ? null : group),
    );
  }
  const cases = hits
    .map((hit) => ({
      ticketId: hit.entry.ticketId,
      machineId: hit.entry.machineId,
      machineCode: hit.entry.machineCode,
      date: hit.entry.date,
      problem: hit.entry.problem,
      action: hit.entry.action,
      spares: spares.get(hit.entry.ticketId) ?? '',
      doneBy: hit.entry.doneBy,
      hours: hit.entry.hours,
      match: Math.round(hit.score * 100),
      where: whereOf(hit.entry.machineId),
    }))
    .sort((left, right) => WHERE_ORDER[left.where] - WHERE_ORDER[right.where])
    .slice(0, SEARCH_LIMIT);
  return { query, machineId, cases };
}
