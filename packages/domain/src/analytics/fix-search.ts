import {
  buildIndex,
  groupsOf,
  hitsOf,
  QUERY_ROW,
  similarCases,
  stemWord,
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

type Index = ReturnType<typeof buildIndex>;

/**
 * Every typed word as the Desk scores it. The figure's own search gives a word no past case uses no weight, so
 * "pallet clamp alarm" on a log without pallet or clamp was scored as "alarm" alone and every alarm showed 100%.
 * Here such a word weighs as much as the rarest word the log knows: it still cannot match anything, so it only
 * lowers every score alike, and the order of the cases stays the figure's.
 */
function typedTerms(query: string, index: Index): ReturnType<typeof termsOf> {
  const rarest = Math.min(index.total, ...index.frequency.values());
  const unknown = Math.log(1 + index.total / Math.max(1, rarest));
  return termsOf(query, index).map((term) => (term.idf > 0 ? term : { ...term, idf: unknown }));
}

/** The word's spellings with two neighbouring letters swapped, in order: "spindel" gives "spindle" among them. */
function swaps(word: string): string[] {
  const out: string[] = [];
  for (let at = 0; at + 1 < word.length; at += 1) {
    if (word[at] === word[at + 1]) continue;
    out.push(word.slice(0, at) + word[at + 1]! + word[at]! + word.slice(at + 2));
  }
  return out;
}

/**
 * Hindi and Gujarati filler as technicians type it in Latin letters ("spindle overload ho gaya", "alarm aave che"):
 * words that say nothing about the fault. Dropped from the question only, so they neither dilute a real match nor
 * match the same filler in an unrelated ticket. Words that describe a state ("band", "chalu") or are also English
 * fault words ("lag", "pan") stay.
 */
const FILLER: ReadonlySet<string> = new Set(
  `ho hua hui hue gaya gayi gaye gya hai hain he hota hoti hote tha thi the raha rahi rahe rha rhi nahi nahin nai
  ka ki ke ko se me mein mai par pe aur ya bhi kar karo kare karna kiya kya koi kuch ek ye yeh wo woh jata jati jaata
  laga lagi lagta lagti abhi bahut
  che chhe thay thaay thayu thai thau thaye nathi nathe ma nu na ne ni no ane hatu hati hato aave aavto
  aavti aavyu gayu jaay jay karvu karyu kyare`.split(/\s+/),
);

/**
 * The query without filler, each swapped-letter slip put right. The figure's typo rule counts a swap as two edits, so
 * "spindel" missed every spindle case and matched a rare neighbour ("spinder") instead, which then outscored the
 * real fixes. A word the log already uses, or one no swap turns into a logged word, stays as typed.
 */
function cleaned(query: string, index: Index): string {
  return query.replace(/[a-z]+/gi, (typed) => {
    const word = typed.toLowerCase();
    if (FILLER.has(word)) return ' ';
    if (word.length < 4 || index.frequency.has(stemWord(word))) return typed;
    return swaps(word).find((swap) => index.frequency.has(stemWord(swap))) ?? typed;
  });
}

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
    const words = cleaned(query, index);
    const row = { ...QUERY_ROW, problem: words } as ReportRow;
    const group = problemGroupOf(row, {}, groupsOf(data));
    const terms = typedTerms(words, index);
    // The problem-group bonus would lift a case missing a typed word back to 100%, so it needs every word known.
    const whole = terms.every((term) => term.candidates.size > 0);
    hits = similarCases(hitsOf(index, terms, whole && group !== OTHER_PROBLEM ? group : null));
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
