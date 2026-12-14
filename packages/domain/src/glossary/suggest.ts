import { DEFAULT_GLOSSARY, normaliseText, type Glossary } from './normalise.js';
import { DISTINCT_WORDS } from './terms.js';

/** A word the glossary does not know that looks like a misspelling of a term. A person confirms or rejects it. */
export interface SpellingSuggestion {
  readonly spelling: string;
  readonly term: string;
  /** How many of the texts read hold the spelling. */
  readonly count: number;
}

/** A shorter word than this is too easy to mistake for another word. */
const MIN_LENGTH = 4;
/** Terms up to this long allow one slip; longer terms allow two. */
const SHORT_TERM = 6;

/** Edits between two words, counting two swapped neighbours as one slip (Damerau's optimal string alignment). */
export function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        best = Math.min(best, d[i - 2]![j - 2]! + 1);
      d[i]![j] = best;
    }
  }
  return d[a.length]![b.length]!;
}

/** The term a word most likely misspells, or null. Only a term with the same first letter is considered. */
export function nearestTerm(word: string, glossary: Glossary = DEFAULT_GLOSSARY): string | null {
  if (word.length < MIN_LENGTH || !/^[a-z]+$/.test(word)) return null;
  if (glossary.bySpelling.has(word) || DISTINCT_WORDS.has(word)) return null;
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const term of glossary.terms) {
    if (term[0] !== word[0]) continue;
    const allowed = term.length <= SHORT_TERM ? 1 : 2;
    if (Math.abs(term.length - word.length) > allowed) continue;
    const distance = editDistance(word, term);
    if (distance <= allowed && distance < bestDistance) {
      best = term;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * New spellings to put in front of a person, most frequent first. Nothing here is applied: a suggestion becomes a
 * spelling only when someone confirms it, and a rejected one is passed back in `rejected` so it is not asked again.
 */
export function suggestSpellings(
  texts: readonly string[],
  glossary: Glossary = DEFAULT_GLOSSARY,
  rejected: ReadonlySet<string> = new Set(),
): SpellingSuggestion[] {
  const counts = new Map<string, number>();
  for (const text of texts) {
    const seen = new Set<string>();
    for (const word of normaliseText(text, glossary).words) {
      if (word.term !== null || seen.has(word.key)) continue;
      seen.add(word.key);
      counts.set(word.key, (counts.get(word.key) ?? 0) + 1);
    }
  }
  const out: SpellingSuggestion[] = [];
  for (const [spelling, count] of counts) {
    if (rejected.has(spelling)) continue;
    const term = nearestTerm(spelling, glossary);
    if (term !== null) out.push({ spelling, term, count });
  }
  return out.sort((a, b) => b.count - a.count || a.spelling.localeCompare(b.spelling));
}
