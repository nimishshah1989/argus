/**
 * Pure rules for manuals (ADR 0165): cutting page text into passages, the words a question is searched by, and
 * whether a quote really is in a passage.
 */

/** A page with fewer letters and digits than this holds no readable text: a scan, a drawing or a blank page. */
const MIN_PAGE_CHARS = 40;
/** About 600 words: long enough to hold a procedure, short enough that eight fit one question. */
const MAX_PASSAGE_CHARS = 3600;
const MAX_HEADING_CHARS = 90;

export interface Passage {
  page: number;
  seq: number;
  section: string | null;
  body: string;
}

const clean = (line: string): string => line.replace(/\s+/g, ' ').trim();
const readable = (text: string): number => (text.match(/[\p{L}\p{N}]/gu) ?? []).length;

/**
 * A line that reads as a heading: short, no full stop at the end, and either numbered ("4.2 Spindle lubrication"),
 * or written in capitals ("ALARM LIST"). Ordinary sentences are not headings.
 */
export function isHeading(line: string): boolean {
  if (line.length < 3 || line.length > MAX_HEADING_CHARS || /[.:;,]$/.test(line)) return false;
  if (/^(\d+(\.\d+){0,3}|[A-Z](\.\d+)+|chapter\s+\d+|section\s+\d+)\.?\s+\p{L}/iu.test(line))
    return true;
  const letters = line.replace(/[^\p{L}]/gu, '');
  return (
    letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()
  );
}

/** Cuts a long text at paragraph, then sentence, then word boundaries, never above the limit. */
function cut(text: string, limit = MAX_PASSAGE_CHARS): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    const window = rest.slice(0, limit);
    const at = Math.max(
      window.lastIndexOf('\n'),
      window.lastIndexOf('. ') + 1,
      window.lastIndexOf(' '),
    );
    const end = at > limit / 2 ? at : limit;
    parts.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trim();
  }
  if (rest.trim() !== '') parts.push(rest.trim());
  return parts;
}

/**
 * Passages of a manual from the text of its pages (page 1 first). The heading a page falls under carries over to the
 * next pages until a new heading appears. `textPages` counts the pages that held readable text.
 */
export function passagesOf(pages: readonly string[]): { passages: Passage[]; textPages: number } {
  const passages: Passage[] = [];
  let section: string | null = null;
  let textPages = 0;
  pages.forEach((raw, index) => {
    if (readable(raw) < MIN_PAGE_CHARS) return;
    textPages += 1;
    const lines = raw
      .split(/\r?\n/)
      .map(clean)
      .filter((l) => l !== '');
    let pageSection = section;
    const body: string[] = [];
    for (const line of lines) {
      if (isHeading(line)) {
        if (body.length === 0) pageSection = line;
        section = line;
      }
      body.push(line);
    }
    for (const part of cut(body.join('\n')))
      passages.push({ page: index + 1, seq: passages.length, section: pageSection, body: part });
  });
  return { passages, textPages };
}

/** Words that say nothing about a machine; Postgres drops its own English stop words too. */
const FILLER = new Set(
  'what how why when where which who is are was were the a an to of in on for and or do does did can could should would will my our this that it its with from at by be been not no yes please tell me about machine kya hai kaise kyun nahi'.split(
    ' ',
  ),
);
const MAX_WORDS = 24;

/**
 * The words a question or a ticket's problem is searched by: Latin letters and digits only (codes such as SV0401
 * stay whole), lowercase, without filler, at most 24, first ones first. Text in another script gives no words.
 */
export function searchWords(...texts: (string | null | undefined)[]): string[] {
  const words: string[] = [];
  for (const text of texts) {
    for (const word of (text ?? '')
      .toLowerCase()
      .normalize('NFKC')
      .split(/[^a-z0-9]+/)) {
      if (word.length < 2 || FILLER.has(word) || words.includes(word)) continue;
      words.push(word);
      if (words.length === MAX_WORDS) return words;
    }
  }
  return words;
}

/** Letters, digits and marks, one space between them, padded so a whole-word run can be looked for. */
const plain = (text: string): string =>
  ` ${text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim()} `;

/** True when the quote, word for word, is in the passage. A quote of fewer than two words proves nothing. */
export function quoteIn(quote: string, body: string): boolean {
  const q = plain(quote);
  if (q.trim().split(' ').length < 2) return false;
  return plain(body).includes(q);
}
