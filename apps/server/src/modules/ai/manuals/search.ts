import type { PoolClient } from 'pg';
import { chunksByCode, chunksByMeaning, chunksByWords, type LibraryHit } from '../repo/library.js';
import { rankByAxis } from './axis.js';
import { alarmRowCount, codesAsked } from './codes.js';
import { fuse, questionInManualWords } from './library.js';
import { withLoanwords } from './loanwords.js';
import { searchWords } from './passages.js';
import { vectorLiteral, type Reader } from './reader.js';

type Db = Pick<PoolClient, 'query'>;

/**
 * Below this meaning match, with no code found, the answer is "Not in the manuals". Set from the test set on the two
 * Feeler FMH 500 manuals (ADR 0166); moved only with a new run of that set.
 */
export const MEANING_FLOOR = 0.45;

/** "Not in the manuals" unless a code matched, or meaning search found something close, or (without it) words did. */
export function isFound(result: LibraryResult): boolean {
  if (result.codeFound) return true;
  if (result.best !== null) return result.best >= MEANING_FLOOR;
  return result.hits.length > 0;
}

/**
 * A page of an alarm table read as one passage runs several alarms together; each of its rows is also kept on its own
 * (codeRows), so the rows answer and the whole table never does.
 */
const notATable = (h: LibraryHit): boolean => h.kind !== 'passage' || alarmRowCount(h.body) < 2;

/** How many rows each search brings before they are merged. */
const EACH = 20;

export interface LibraryResult {
  hits: (LibraryHit & { by: ('code' | 'words' | 'meaning')[]; similarity: number | null })[];
  /** The best meaning match, 0 to 1; null when meaning search did not run (no reader, or it failed). */
  best: number | null;
  /** Whether an alarm or signal code in the question was found in the manuals. */
  codeFound: boolean;
}

/**
 * Searches the ready manuals of one machine three ways (ADR 0166): codes the question names (alarm 2105, signal X12.3)
 * straight from the manuals' tables, words (with the plant's word pairs turned into the manual's words), and meaning
 * (any language, through the reader's vectors). Withheld rows are never returned. Without a reader, or when it fails,
 * codes and words still answer.
 */
export async function searchLibrary(
  tx: Db,
  tenantId: string,
  reader: Reader | null,
  query: {
    documentIds: string[];
    text: string;
    words: Readonly<Record<string, string>>;
    limit: number;
    /** A vector made before the transaction, so no database work waits on the reader. */
    vector?: number[] | null;
  },
): Promise<LibraryResult> {
  const { documentIds, text, limit } = query;
  const byCode = await chunksByCode(tx, tenantId, {
    documentIds,
    codes: codesAsked(text),
    limit: 4,
  });
  const byWords = (
    await chunksByWords(tx, tenantId, {
      documentIds,
      words: searchWords(questionInManualWords(withLoanwords(text), query.words)),
      limit: EACH,
    })
  ).filter(notATable);
  const meaning = await byMeaningOf(tx, tenantId, reader, query);
  const byMeaning = meaning.filter(notATable);
  const all = new Map<string, LibraryHit>();
  for (const h of [...byCode, ...byWords, ...byMeaning]) all.set(h.id, h);
  const similarity = new Map(byMeaning.map((h) => [h.id, h.similarity]));
  const order = fuse(
    {
      byCode: byCode.map((h) => h.id),
      byWords: byWords.map((h) => h.id),
      byMeaning: byMeaning.map((h) => h.id),
    },
    Math.max(limit, EACH * 2 + byCode.length),
  );
  const codeIds = new Set(byCode.map((h) => h.id));
  const wordIds = new Set(byWords.map((h) => h.id));
  const hits = order.map((id) => ({
    ...all.get(id)!,
    by: [
      ...(codeIds.has(id) ? (['code'] as const) : []),
      ...(wordIds.has(id) ? (['words'] as const) : []),
      ...(similarity.has(id) ? (['meaning'] as const) : []),
    ],
    similarity: similarity.get(id) ?? null,
  }));
  return {
    hits: rankByAxis(hits, text).slice(0, limit),
    best: byMeaning.length > 0 ? byMeaning[0]!.similarity : null,
    codeFound: byCode.length > 0,
  };
}

/** Rows close in meaning to the question (ADR 0166), or none when there is no reader or it fails. */
async function byMeaningOf(
  tx: Db,
  tenantId: string,
  reader: Reader | null,
  query: { documentIds: string[]; text: string; vector?: number[] | null },
): Promise<(LibraryHit & { similarity: number })[]> {
  let vector = query.vector ?? null;
  if (vector === null && reader !== null) vector = await embedQuestion(reader, query.text);
  if (!vector) return [];
  return chunksByMeaning(tx, tenantId, {
    documentIds: query.documentIds,
    vector: vectorLiteral(vector),
    limit: EACH,
  });
}

/** The question's vector, or null when the reader is down: a question still gets code and word search. */
export async function embedQuestion(reader: Reader, text: string): Promise<number[] | null> {
  try {
    return (await reader.embed([text.slice(0, 2000)])).vectors[0] ?? null;
  } catch {
    return null;
  }
}

/** The plant's word pairs of several manuals, as one list. */
export function mergedWords(
  lists: readonly Readonly<Record<string, string>>[],
): Record<string, string> {
  return Object.assign({}, ...lists) as Record<string, string>;
}
