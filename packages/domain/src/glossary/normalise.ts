import { GLOSSARY_TERMS, SCRIPT_ONLY_SPELLINGS, type GlossaryTerm } from './terms.js';
import { hasIndicScript, transliterate } from './transliterate.js';

/** One spelling a plant has confirmed for a term, on top of the built-in table. */
export interface ConfirmedSpelling {
  readonly spelling: string;
  readonly term: string;
}

/** A glossary ready to look words up in: every known spelling (and every term itself) to its term. */
export interface Glossary {
  readonly terms: ReadonlySet<string>;
  readonly bySpelling: ReadonlyMap<string, string>;
  readonly scriptOnly: ReadonlyMap<string, string>;
}

/**
 * The built-in table plus a plant's confirmed spellings (its `glossary_term` rows). A confirmed spelling can add a
 * word to an existing term or name a new term, but it never re-points a term or a built-in spelling: the built-in
 * table wins. Spellings are single words; a source of several words is left to its separate words.
 */
export function buildGlossary(
  confirmed: readonly ConfirmedSpelling[] = [],
  base: readonly GlossaryTerm[] = GLOSSARY_TERMS,
): Glossary {
  const terms = new Set(base.map((t) => t.term));
  const bySpelling = new Map<string, string>();
  for (const { term, spellings } of base) {
    bySpelling.set(term, term);
    for (const spelling of spellings) bySpelling.set(spelling, term);
  }
  for (const { spelling, term } of confirmed) {
    const key = wordKey(spelling);
    const named = term.trim().toLowerCase();
    // A correction may point at another spelling ("leakeg" to "leakge"); follow it to the term.
    const target = bySpelling.get(named) ?? named;
    if (key === '' || target === '' || /\s/.test(key) || bySpelling.has(key)) continue;
    terms.add(target);
    if (!bySpelling.has(target)) bySpelling.set(target, target);
    bySpelling.set(key, target);
  }
  return { terms, bySpelling, scriptOnly: new Map(Object.entries(SCRIPT_ONLY_SPELLINGS)) };
}

export const DEFAULT_GLOSSARY: Glossary = buildGlossary();

/** One word of the text and what the glossary made of it. */
export interface NormalisedWord {
  /** The word exactly as written, in its own script and case. */
  readonly written: string;
  /** The word in lower-case English letters: what the glossary looks up and what a suggestion is keyed by. */
  readonly key: string;
  /** The glossary term the word folds into, or null when the glossary does not know it. */
  readonly term: string | null;
}

export interface Normalised {
  /** The text exactly as the person wrote or said it. Never changed. */
  readonly original: string;
  /** The same sentence in lower case with every known spelling replaced by its term: the form to count and search. */
  readonly normalised: string;
  /** The distinct glossary terms found, in the order they first appear. */
  readonly terms: readonly string[];
  readonly words: readonly NormalisedWord[];
}

/** Letters and digits of any script, with a hyphen or apostrophe allowed inside ("VC-6", "x-axis"). */
const WORD = /[\p{L}\p{M}\p{N}\u200c\u200d]+(?:[-'][\p{L}\p{M}\p{N}\u200c\u200d]+)*/gu;
/** Joiners a keyboard or recogniser may leave inside a script word; they carry no sound. */
const INVISIBLE = /[‌‍]/g;

/** The words of a line as written, without the punctuation around them. */
export function splitWords(text: string): string[] {
  return text.match(WORD) ?? [];
}

/** A written word as the glossary keys it: script read into English letters, lower case. */
export function wordKey(written: string): string {
  const clean = written.normalize('NFC').replace(INVISIBLE, '').trim();
  return (hasIndicScript(clean) ? transliterate(clean) : clean).toLowerCase();
}

function termOf(written: string, key: string, glossary: Glossary): string | null {
  const known = glossary.bySpelling.get(key);
  if (known !== undefined) return known;
  return hasIndicScript(written) ? (glossary.scriptOnly.get(key) ?? null) : null;
}

/**
 * Fold a line of floor text into glossary terms. The original is returned untouched beside the normalised form, so
 * the caller stores both and the worker's own words are never overwritten.
 */
export function normaliseText(text: string, glossary: Glossary = DEFAULT_GLOSSARY): Normalised {
  const words: NormalisedWord[] = [];
  const terms: string[] = [];
  for (const match of text.matchAll(WORD)) {
    const written = match[0];
    const key = wordKey(written);
    const term = termOf(written, key, glossary);
    if (term !== null && !terms.includes(term)) terms.push(term);
    words.push({ written, key, term });
  }
  return {
    original: text,
    normalised: words.map((w) => w.term ?? w.key).join(' '),
    terms,
    words,
  };
}
