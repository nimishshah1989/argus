import { fixFirstBreaches, type Breach, type Peer } from '@uptimo/domain/fix-first';
import { fill } from '../../../i18n/fill.js';
import type { EntityChipProps } from '../../../ui/v2/entity-chip.js';
import type { FixCardView } from '../../../ui/v2/fix-first.js';
import { exact } from '../../../ui/v2/format.js';
import type { PrintedTable } from '../../../ui/v2/domain/printed-table.js';

/** The words of the Fix-first cards; `{…}` filled by the screen. */
export type ProblemFixWords = {
  title: string;
  sub: string;
  allNormal: string;
  /** `{ratio}`: how many times the average group. */
  tagPeers: string;
  tagTrend: string;
  /** `{hours}`. */
  size: string;
  /** `{count}` breakdowns, `{machines}` machines. */
  sizeSub: string;
  /** `{hours}`, `{plant}` (the average group's hours), `{groups}` (how many groups). */
  whyPeers: string;
  /** `{hours}`, `{baseline}` (the worst of its last 3 months). */
  whyTrend: string;
  /** `{n}`: repeat offender machines with this problem. */
  whyRepeats: string;
  action: string;
};

/** Monthly hours per problem group, the last three months oldest first; absent while the engine sends none. */
export type GroupHistory = ReadonlyMap<string, readonly (number | null)[]>;

/** Where a card's one action goes: the Why-Why page, where a root cause is worked out and assigned. */
export const WHY_WHY_PATH = '/analytics/breakdowns?screen=a6-why-why';
const CHIPS = 3;
const PLAIN_NUMBER = /^-?\d[\d,]*(\.\d+)?$/;

const numberOf = (text: string | undefined): number | null =>
  text !== undefined && PLAIN_NUMBER.test(text) ? Number(text.replace(/,/g, '')) : null;
const column = (table: PrintedTable, label: string) =>
  table.header.findIndex((h) => h.label === label);

/** The repeat offender machines whose problem group is `group`, as chips, the first three in the engine's order. */
function repeatMachines(repeats: PrintedTable | null, group: string): EntityChipProps[] {
  if (!repeats) return [];
  const at = column(repeats, 'Problem group');
  if (at < 0) return [];
  const seen = new Set<string>();
  return repeats.rows
    .filter((row) => row[at]?.text === group)
    .flatMap((row) => row[0]?.chips ?? [])
    .filter((chip) => chip.kind === 'machine' && !seen.has(chip.id) && seen.add(chip.id))
    .slice(0, CHIPS);
}

/**
 * The problem groups as peers (ADR 0072 decision 6): value and weight are each group's hours; the plant figure is the
 * average group's hours (all hours over all groups with a number). Null without a groups table or an Hours column.
 */
export function groupPeers(
  groups: PrintedTable | null,
  history?: GroupHistory,
): { peers: Peer[]; plant: number | null } | null {
  if (!groups) return null;
  const name = column(groups, 'Problem group');
  const hours = column(groups, 'Hours');
  if (name < 0 || hours < 0) return null;
  const peers = groups.rows.flatMap((row): Peer[] => {
    const value = numberOf(row[hours]?.text);
    const id = row[name]?.text ?? '';
    if (value === null || id === '') return [];
    const months = history?.get(id);
    return [{ id, name: id, value, weight: value, ...(months ? { history: months } : {}) }];
  });
  const total = peers.reduce((sum, p) => sum + (p.value ?? 0), 0);
  return { peers, plant: peers.length > 0 ? total / peers.length : null };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

type CardInput = {
  groups: PrintedTable;
  repeats: PrintedTable | null;
  /** How many groups the average is over. */
  count: number;
  words: ProblemFixWords;
};

function cardOf(breach: Breach, { groups, repeats, count, words }: CardInput): FixCardView {
  const row = groups.rows.find((r) => r[column(groups, 'Problem group')]?.text === breach.name);
  const cell = (label: string) => row?.[column(groups, label)]?.text ?? '';
  const hours = exact(breach.value);
  const machines = repeatMachines(repeats, breach.name);
  const why =
    breach.reason === 'peers'
      ? fill(words.whyPeers, { hours, plant: exact(round1(breach.baseline)), groups: count })
      : fill(words.whyTrend, { hours, baseline: exact(breach.baseline) });
  return {
    id: breach.id,
    tag:
      breach.reason === 'peers'
        ? fill(words.tagPeers, { ratio: exact(round1(breach.ratio)) })
        : words.tagTrend,
    tone: breach.reason === 'peers' ? 'loss' : 'risk',
    title: breach.name,
    size: fill(words.size, { hours }),
    sizeSub: fill(words.sizeSub, { count: cell('Breakdowns'), machines: cell('Machines') }),
    why: machines.length > 0 ? `${why} ${fill(words.whyRepeats, { n: machines.length })}` : why,
    entities: machines,
    action: { label: words.action, href: WHY_WHY_PATH },
  };
}

/**
 * Layer 2 of Problem Analysis: at most three cards from `fixFirstBreaches` over the problem groups (hours, worse when
 * high), biggest first. A group breaches when its hours are at least twice the average group, or (when monthly history
 * exists) more than each of its last three months. No breach, no card; there are no plant targets yet.
 */
export function problemFixFirst(
  groups: PrintedTable | null,
  repeats: PrintedTable | null,
  words: ProblemFixWords,
  history?: GroupHistory,
): FixCardView[] {
  const read = groupPeers(groups, history);
  if (!groups || !read) return [];
  return fixFirstBreaches(read.peers, read.plant, { worse: 'high' }).map((breach) =>
    cardOf(breach, { groups, repeats, count: read.peers.length, words }),
  );
}
