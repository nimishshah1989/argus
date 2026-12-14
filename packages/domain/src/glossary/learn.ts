import { wordKey } from './normalise.js';

export interface HeardPair {
  heard: string;
  approved: string;
}
export interface Correction {
  heard: string;
  approved: string;
  count: number;
}

const words = (text: string): string[] => text.split(/\s+/).filter((w) => w !== '');

/**
 * The words a worker changed, counted over many notes. Only a note whose word count stayed the same is read, so each
 * changed word has one clear partner; a rewritten sentence teaches nothing safe. Two spellings of one word (the same
 * reading in English letters) are not a correction. Words are returned as first written, most frequent first.
 */
export function corrections(pairs: readonly HeardPair[], atLeast = 2): Correction[] {
  const seen = new Map<string, Correction>();
  for (const pair of pairs) {
    const heard = words(pair.heard);
    const approved = words(pair.approved);
    if (heard.length !== approved.length) continue;
    heard.forEach((word, i) => {
      const from = wordKey(word);
      const to = wordKey(approved[i]!);
      if (from === '' || to === '' || from === to) return;
      const key = `${from}\u0000${to}`;
      const entry = seen.get(key) ?? { heard: word, approved: approved[i]!, count: 0 };
      entry.count += 1;
      seen.set(key, entry);
    });
  }
  return [...seen.values()]
    .filter((c) => c.count >= atLeast)
    .sort((a, b) => b.count - a.count || a.heard.localeCompare(b.heard));
}
