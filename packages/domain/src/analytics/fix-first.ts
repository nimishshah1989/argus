/**
 * Which items earn a "Fix first" card (ADR 0069, decision 6, Nimish 13 Dec 2026): an item breaches when it is worse
 * than each of its own last three months, or at least `minRatio`× worse than the plant figure for its peers. The
 * plant's own targets join later as settings; until then no card claims one. The result is data, not words: the
 * screen's adapter writes the card in the reader's language (UX-RULES rule 29: the screen prints, the engine decides).
 */

export type Worse = 'high' | 'low';

export interface Peer {
  id: string;
  name: string;
  /** This period's value; null when the item has nothing to measure (it never breaches). */
  value: number | null;
  /** The last three periods before this one, oldest first; null where a period had nothing to measure. */
  history?: readonly (number | null)[];
  /** What the item costs, to rank by: hours lost this period (or rupees). Bigger first. */
  weight: number;
}

export type BreachReason = 'peers' | 'trend';

export interface Breach {
  id: string;
  name: string;
  value: number;
  reason: BreachReason;
  /** What it was held against: the plant figure ('peers') or the best of its own last months ('trend'). */
  baseline: number;
  /** How many times worse than the baseline, always ≥ 1 (MTBF-like measures are inverted). */
  ratio: number;
  weight: number;
}

const worseBy = (value: number, baseline: number, worse: Worse) =>
  worse === 'high' ? value / baseline : baseline / value;

/** The trend baseline: the least bad of the last three months, when all three were measured. */
function trendBaseline(
  history: readonly (number | null)[] | undefined,
  worse: Worse,
): number | null {
  if (!history || history.length < 3) return null;
  const last = history.slice(-3);
  if (last.some((v) => v === null || !Number.isFinite(v))) return null;
  const values = last as number[];
  return worse === 'high' ? Math.max(...values) : Math.min(...values);
}

/** One item's breach, or null: peers first (the stronger claim), then its own trend. */
function breachOf(peer: Peer, plant: number | null, worse: Worse, minRatio: number): Breach | null {
  const { value } = peer;
  if (value === null || !Number.isFinite(value) || value <= 0) return null;
  if (plant !== null && plant > 0) {
    const ratio = worseBy(value, plant, worse);
    if (ratio >= minRatio) return { ...pick(peer), value, reason: 'peers', baseline: plant, ratio };
  }
  const baseline = trendBaseline(peer.history, worse);
  if (baseline === null || baseline <= 0) return null;
  const ratio = worseBy(value, baseline, worse);
  return ratio > 1 ? { ...pick(peer), value, reason: 'trend', baseline, ratio } : null;
}

/**
 * The breaching items, at most `max`, biggest `weight` first (then the larger ratio, then name, so the order is
 * stable). An item that breaches both ways is reported once, as `peers`. A plant figure of 0 or less, or a value of
 * 0, cannot be compared and never breaches on peers.
 */
export function fixFirstBreaches(
  peers: readonly Peer[],
  plant: number | null,
  { worse, minRatio = 2, max = 3 }: { worse: Worse; minRatio?: number; max?: number },
): Breach[] {
  return peers
    .map((peer) => breachOf(peer, plant, worse, minRatio))
    .filter((b): b is Breach => b !== null)
    .sort((a, b) => b.weight - a.weight || b.ratio - a.ratio || a.name.localeCompare(b.name))
    .slice(0, max);
}

const pick = ({ id, name, weight }: Peer) => ({ id, name, weight });
