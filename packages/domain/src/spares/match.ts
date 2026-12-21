/**
 * Which spare a typed name probably is (ADR 0090, point 5). It only ever suggests: "Bearing 6204" and "Bearing 6205"
 * differ by one character and are two parts, so a person confirms every match.
 */
export interface MatchTarget {
  id: string;
  code: string;
  name: string;
  aliases: readonly string[];
}

export interface MatchSuggestion {
  id: string;
  score: number;
}

/**
 * Lower case, punctuation to spaces, one space between words. Combining marks stay: in Gujarati and Hindi the vowel
 * signs are marks, and without them "belt" and "bolt" are one word. The same letters are the same key however the
 * keyboard composed them (NFC), and the invisible joiners of those scripts are dropped, not read as a space. A size
 * is one word however it was spaced:
 * "35 x 52 x 7", "35X52X7" and "35×52×7" are all "35x52x7".
 */
export const spareKey = (text: string): string =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u200c\u200d]/g, '')
    .replace(/(\d)\s*[x×*]\s*(?=\d)/g, '$1x')
    .replace(/[^\p{L}\p{M}\p{N}.]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokens = (key: string): string[] => (key === '' ? [] : key.split(' '));
const hasDigit = (token: string): boolean => /\d/.test(token);

/** Edit distance, two rows at a time. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const swap = previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1);
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, swap);
    }
    previous = current;
  }
  return previous[b.length]!;
}

/** Two words are the same word misspelt: "bering" and "bearing", never "6204" and "6205". */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (hasDigit(a) || hasDigit(b)) return false;
  const longest = Math.max(a.length, b.length);
  return longest >= 4 && editDistance(a, b) <= (longest >= 8 ? 2 : 1);
}

/** 0 to 1 for two names already cut into words; see `similarity`. */
function wordsAlike(left: readonly string[], right: readonly string[]): number {
  if (left.length === 0 || right.length === 0) return 0;
  const leftNumbers = left.filter(hasDigit);
  const rightNumbers = right.filter(hasDigit);
  if (
    leftNumbers.length > 0 &&
    rightNumbers.length > 0 &&
    !leftNumbers.some((n) => rightNumbers.includes(n))
  )
    return 0;
  const rest = [...right];
  let common = 0;
  for (const word of left) {
    const at = rest.findIndex((other) => sameWord(word, other));
    if (at >= 0) {
      common += 1;
      rest.splice(at, 1);
    }
  }
  return common / (left.length + right.length - common);
}

/**
 * 0 to 1: the share of words the two names have in common, a misspelt word counting as the word. A size or part
 * number (any word with a digit) that one name has and the other contradicts makes them different parts: 0.
 */
export const similarity = (a: string, b: string): number =>
  wordsAlike(tokens(spareKey(a)), tokens(spareKey(b)));

export const MATCH_FLOOR = 0.5;

/** A spare's spellings, keyed and cut into words once. */
interface Prepared {
  id: string;
  names: { key: string; words: string[] }[];
}

/** One list of spares is prepared once however many typed names are held against it (a queue asks per name). */
const PREPARED = new WeakMap<readonly MatchTarget[], Prepared[]>();

function prepared(targets: readonly MatchTarget[]): Prepared[] {
  const known = PREPARED.get(targets);
  if (known) return known;
  const made = targets.map((target) => ({
    id: target.id,
    names: [target.name, target.code, ...target.aliases].map((name) => {
      const key = spareKey(name);
      return { key, words: tokens(key) };
    }),
  }));
  PREPARED.set(targets, made);
  return made;
}

/** Up to three spares the typed name may be, best first; a spelling already kept as an alias scores 1. */
export function suggestMatches(
  typed: string,
  targets: readonly MatchTarget[],
  limit = 3,
): MatchSuggestion[] {
  const key = spareKey(typed);
  const words = tokens(key);
  const scored: MatchSuggestion[] = [];
  for (const target of prepared(targets)) {
    const exact = target.names.some((name) => name.key === key);
    const score = exact
      ? 1
      : Math.max(...target.names.map((name) => wordsAlike(words, name.words)));
    if (score >= MATCH_FLOOR) scored.push({ id: target.id, score: Math.round(score * 100) / 100 });
  }
  return scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, limit);
}

const NOT_A_SPARE = new Set([
  '',
  '-',
  '--',
  'na',
  'n/a',
  'n.a',
  'nil',
  'no',
  'none',
  'yes',
  'no spare',
  'not used',
]);

/**
 * The spare names in the one text field of an old report. The importer joined the three boxes of the old tool with
 * ", ", so that is what splits them; "no", "nil" and the like are not names.
 */
export function namesInReportText(text: string | null): string[] {
  return (text ?? '')
    .split(/,\s+|;|\n/)
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .filter((part) => !NOT_A_SPARE.has(part.toLowerCase()) && part.length <= 200);
}
