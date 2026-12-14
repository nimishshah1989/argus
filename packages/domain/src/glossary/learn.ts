import { splitWords, wordKey } from './normalise.js';
import { editDistance } from './suggest.js';

export interface HeardPair {
  heard: string;
  approved: string;
}
export interface Correction {
  heard: string;
  approved: string;
  count: number;
}

/**
 * A misheard word still sounds like the word that was meant: at most half of its letters differ. "stopped" changed
 * to "running" is a person changing what they say, not a correction of the hearing. A rule of thumb, not a proof,
 * which is why a correction also has to be seen more than once before it counts.
 */
const soundsAlike = (from: string, to: string): boolean =>
  editDistance(from, to) <= Math.ceil(Math.max(from.length, to.length) / 2);

/** The changed words of one note, or none when the note teaches nothing safe. */
function changes(
  pair: HeardPair,
): Array<{ from: string; to: string; heard: string; approved: string }> {
  const heard = splitWords(pair.heard);
  const approved = splitWords(pair.approved);
  if (heard.length !== approved.length) return [];
  const out = heard.flatMap((word, i) => {
    const from = wordKey(word);
    const to = wordKey(approved[i]!);
    return from === to ? [] : [{ from, to, heard: word, approved: approved[i]! }];
  });
  // Most of the words changed: the sentence was rewritten, and position no longer pairs the words.
  if (out.length * 2 > heard.length) return [];
  return out.filter((c) => soundsAlike(c.from, c.to));
}

/**
 * The words a worker changed, counted over many notes. A note is read only when its word count stayed the same and
 * at most half of its words changed, so each changed word has one clear partner; a rewritten sentence teaches
 * nothing safe. Punctuation is not part of a word. Two spellings of one word (the same reading in English letters)
 * are not a correction. Words are returned as first written, most frequent first.
 */
export function corrections(pairs: readonly HeardPair[], atLeast = 2): Correction[] {
  const seen = new Map<string, Correction>();
  for (const change of pairs.flatMap(changes)) {
    const key = `${change.from}\u0000${change.to}`;
    const entry = seen.get(key) ?? { heard: change.heard, approved: change.approved, count: 0 };
    entry.count += 1;
    seen.set(key, entry);
  }
  return [...seen.values()]
    .filter((c) => c.count >= atLeast)
    .sort((a, b) => b.count - a.count || a.heard.localeCompare(b.heard));
}
