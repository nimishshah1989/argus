/**
 * Pure rules for the manual library (ADR 0166): from pages as read to the rows that are searched, the check a page
 * waits on, the plant's word pairs, and the merge of word search and meaning search.
 */
import { codeRows, compareReaders, mendSlips } from './codes.js';
import { passagesOf } from './passages.js';
import { isRestricted } from './safety.js';

export interface PageText {
  page: number;
  body: string;
}

export interface LibraryChunk {
  page: number;
  seq: number;
  kind: 'passage' | 'alarm' | 'signal';
  code: string | null;
  section: string | null;
  body: string;
  restricted: boolean;
}

/**
 * Every searched row of a manual: its passages (headings carried across pages), then each alarm row and signal row
 * of its tables under its code. A passage or row that tells how to switch off a guard is marked restricted.
 */
export function chunksOf(pages: readonly PageText[]): LibraryChunk[] {
  const last = pages.reduce((m, p) => Math.max(m, p.page), 0);
  const texts: string[] = Array.from({ length: last }, () => '');
  for (const p of pages) texts[p.page - 1] = p.body;
  const chunks: LibraryChunk[] = passagesOf(texts).passages.map((p) => ({
    ...p,
    kind: 'passage',
    code: null,
    restricted: isRestricted(`${p.section ?? ''}\n${p.body}`),
  }));
  const sorted = [...pages].sort((a, b) => a.page - b.page);
  // A step can slip into the next alarm's row on the next page too: mend over the whole manual.
  const rows = mendSlips(
    sorted.flatMap((p) => codeRows(p.body).map((row) => ({ ...row, page: p.page }))),
  );
  for (const row of rows) {
    chunks.push({
      page: row.page,
      seq: chunks.length,
      kind: row.kind,
      code: row.code,
      section: row.title,
      body: row.body,
      restricted: isRestricted(row.body),
    });
  }
  return chunks;
}

/** Below this mean OCR confidence a page waits for a person even when the codes agree. */
export const LOW_CONFIDENCE = 0.6;

export interface PageCheck {
  codes: string[];
  unsure: string[];
  status: 'ok' | 'check';
}

/** The codes two readers agree on, the ones only the main reader saw, and whether a person must look at the page. */
export function pageCheck(page: {
  kind: 'text' | 'scan' | 'drawing' | 'blank';
  markdown: string;
  second: string | null;
  confidence: number | null;
}): PageCheck {
  if (page.kind === 'text' || page.kind === 'blank')
    return { ...compareReaders(page.markdown, null), status: 'ok' };
  const { codes, unsure } = compareReaders(page.markdown, page.second);
  const low = page.confidence !== null && page.confidence < LOW_CONFIDENCE;
  return { codes, unsure, status: unsure.length > 0 || low ? 'check' : 'ok' };
}

/** Lowercase words with single spaces, for matching a phrase as whole words. */
const plain = (text: string): string =>
  ` ${text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `;

/**
 * A passage's text as it is turned into a vector: its heading and body, then the plant's word for each manual phrase
 * it uses ("knife arm" -> "ATC arm"), so a question in the plant's words lands on the manual's.
 */
export function textForVector(
  chunk: { section: string | null; body: string },
  words: Readonly<Record<string, string>>,
): string {
  const text = chunk.section ? `${chunk.section}\n${chunk.body}` : chunk.body;
  const hay = plain(text);
  const extra = Object.entries(words)
    .filter(([manual]) => manual.trim() !== '' && hay.includes(plain(manual)))
    .map(([, plant]) => plant);
  return extra.length === 0 ? text : `${text}\n(${[...new Set(extra)].join('; ')})`;
}

/**
 * A question in the manual's words: every plant phrase in it is followed by the manual's phrase, for word search
 * ("ATC arm stuck" -> "ATC arm stuck knife arm").
 */
export function questionInManualWords(
  question: string,
  words: Readonly<Record<string, string>>,
): string {
  const hay = plain(question);
  const extra = Object.entries(words)
    .filter(([, plant]) => plant.trim() !== '' && hay.includes(plain(plant)))
    .map(([manual]) => manual);
  return extra.length === 0 ? question : `${question} ${[...new Set(extra)].join(' ')}`;
}

/** Rank fusion constant: the usual 60, so a passage first in one list and absent from the other still ranks high. */
const RRF_K = 60;

/**
 * Word search and meaning search merged by reciprocal rank fusion: each list adds 1 / (60 + rank). Ids found by a
 * code go first, in their own order.
 */
export function fuse(
  lists: { byCode: readonly string[]; byWords: readonly string[]; byMeaning: readonly string[] },
  limit: number,
): string[] {
  const score = new Map<string, number>();
  for (const list of [lists.byWords, lists.byMeaning])
    list.forEach((id, i) => score.set(id, (score.get(id) ?? 0) + 1 / (RRF_K + i + 1)));
  const ranked = [...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const out: string[] = [];
  for (const id of [...lists.byCode, ...ranked]) {
    if (!out.includes(id)) out.push(id);
    if (out.length === limit) break;
  }
  return out;
}

export interface WithheldBefore {
  page: number;
  code: string | null;
  body: string;
}

/**
 * Rows cut again after a page correction keep every earlier "withheld" decision (ADR 0166): a new row is withheld when
 * its rule says so, when a withheld row of the same page had its code or its text, and, when a withheld row of a page
 * matches no new row, every new row of that page stays withheld until a person releases it. Errs on withholding.
 */
export function keepWithheld(
  before: readonly WithheldBefore[],
  next: readonly LibraryChunk[],
): LibraryChunk[] {
  const same = (w: WithheldBefore, c: LibraryChunk) =>
    w.page === c.page && ((w.code !== null && w.code === c.code) || w.body === c.body);
  const lostPages = new Set(before.filter((w) => !next.some((c) => same(w, c))).map((w) => w.page));
  return next.map((c) =>
    c.restricted || lostPages.has(c.page) || before.some((w) => same(w, c))
      ? { ...c, restricted: true }
      : c,
  );
}
