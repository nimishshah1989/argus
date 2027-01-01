export interface Pair {
  manual: string;
  ours: string;
}

export const wordsToPairs = (words: Record<string, string>): Pair[] =>
  Object.entries(words).map(([manual, ours]) => ({ manual, ours }));

/** Pairs with both sides at least two letters; the last one for a manual word wins. */
export function pairsToWords(pairs: readonly Pair[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of pairs) {
    const a = p.manual.trim();
    const b = p.ours.trim();
    if (a.length >= 2 && b.length >= 2) out[a] = b;
  }
  return out;
}
