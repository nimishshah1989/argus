/**
 * One way to match what a person types against a list, for every search box in Uptimo (ADR 0353). The header search
 * set the standard; this is it, in one place, for the server and the screens alike.
 *
 * - A code is found however it is typed: "VC10", "vc 10", "VC-010" and "VC-10" are the same.
 * - Words may come in any order: "pump hydraulic" finds "Hydraulic pump".
 * - A small typing mistake in a word of four or more letters is forgiven: "hydrolic", "spindel", "mazk".
 *   Numbers and codes are never guessed at: "VC11" never finds VC-10.
 * - The best match comes first: the code that is the text, then codes that start with it, then the rest.
 */

/** How well a row matched; 0 means it did not. Higher is better. */
export type SearchScore = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * A code as people type it: no dashes, spaces, dots or slashes, and no leading zeros in a run of digits, so "TC3",
 * "tc 03" and "TC-03" are all "tc3" (Bhaven's call, 29 Dec).
 */
export function looseText(text: string): string {
  return text
    .toLocaleLowerCase()
    .replace(/[\s\-_./]+/g, '')
    .replace(/(^|\D)0+(?=\d)/g, '$1');
}

/**
 * The words of a text as a person reads them: split at spaces and other punctuation, but a code keeps its dash, dot or
 * slash ("VC-14" is one word, "vc14"), so "vc-14" never matches a row that only has "VC" and "14" apart.
 */
export function searchWords(text: string): string[] {
  return text
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{N}\-_./]+/u)
    .map(looseText)
    .filter((w) => /[\p{L}\p{N}]/u.test(w));
}

/** How many single-letter changes (add, drop, swap two neighbours, replace) turn one word into the other, up to `max`. */
function closeEnough(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d = Math.min(d, before[j - 2]! + 1);
      row.push(d);
      best = Math.min(best, d);
    }
    if (best > max) return false;
    before = prev;
    prev = row;
  }
  return prev[b.length]! <= max;
}

/** Mistakes forgiven in a typed word: none under four letters or in anything with a digit, one, or two from eight. */
function slack(word: string): number {
  if (word.length < 4 || /\p{N}/u.test(word)) return 0;
  return word.length >= 8 ? 2 : 1;
}

/** A typed word against the row's words: a number must be a whole number there; a word may be the start of one. */
function wordFound(typed: string, words: readonly string[], typos: boolean): boolean {
  if (/^\p{N}+$/u.test(typed)) return words.includes(typed);
  if (words.some((w) => w.startsWith(typed) || (typed.length >= 3 && w.includes(typed))))
    return true;
  const max = typos ? slack(typed) : 0;
  if (max === 0) return false;
  return words.some(
    (w) => closeEnough(typed, w, max) || closeEnough(typed, w.slice(0, typed.length), max),
  );
}

/** What a typed text is held against, worked out once per search rather than once per row. */
export interface SearchNeedle {
  plain: string;
  loose: string;
  words: string[];
}

export function searchNeedle(query: string): SearchNeedle {
  const plain = query.trim().toLocaleLowerCase();
  return { plain, loose: looseText(plain), words: searchWords(plain) };
}

type Fields = string | readonly (string | null | undefined)[];

/**
 * How well a row matches a typed text. `fields[0]` is the row's own name or code: a match there ranks above the same
 * match in any other field. A blank text matches everything at the lowest score.
 *
 * 6 the code or name is the text · 5 it starts with the text · 4 it holds the text · 3 another field holds it ·
 * 2 every word is there, in any order · 1 every word is there, allowing a typing mistake · 0 no match.
 */
export function searchScore(query: string | SearchNeedle, fields: Fields): SearchScore {
  const n = typeof query === 'string' ? searchNeedle(query) : query;
  if (n.plain === '') return 1;
  const list = typeof fields === 'string' ? [fields] : fields;
  const all = list.filter((f): f is string => typeof f === 'string' && f !== '');
  if (all.length === 0) return 0;
  return headScore(n, list[0] ?? '') || restScore(n, all);
}

/** 6, 5 or 4 when the row's own code or name is, starts with or holds the text; 0 otherwise. */
function headScore(n: SearchNeedle, head: string): SearchScore {
  if (head === '' || n.loose === '') return 0;
  const lower = head.toLocaleLowerCase();
  const loose = looseText(head);
  if (loose === n.loose || lower === n.plain) return 6;
  if (loose.startsWith(n.loose) || lower.startsWith(n.plain)) return 5;
  return lower.includes(n.plain) || loose.includes(n.loose) ? 4 : 0;
}

/** 3 when any field holds the text, 2 when every word is there, 1 with a typing mistake allowed; 0 otherwise. */
function restScore(n: SearchNeedle, all: readonly string[]): SearchScore {
  const holds = (f: string) =>
    f.toLocaleLowerCase().includes(n.plain) || (n.loose !== '' && looseText(f).includes(n.loose));
  if (all.some(holds)) return 3;
  if (n.words.length === 0) return 0;
  const words = all.flatMap(searchWords);
  if (n.words.every((w) => wordFound(w, words, false))) return 2;
  return n.words.every((w) => wordFound(w, words, true)) ? 1 : 0;
}

/** Whether a row matches a typed text at all. */
export function searchMatches(query: string | SearchNeedle, fields: Fields): boolean {
  return searchScore(query, fields) > 0;
}

/**
 * The rows that match, best first; rows that match equally keep the order they came in. A blank text keeps every row
 * in its order.
 */
export function searchRank<T>(rows: readonly T[], query: string, fields: (row: T) => Fields): T[] {
  const needle = searchNeedle(query);
  if (needle.plain === '') return [...rows];
  return rows
    .map((row, at) => ({ row, at, score: searchScore(needle, fields(row)) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .map((hit) => hit.row);
}
