import type { PoolClient } from 'pg';
import { normaliseText, type Glossary, type Normalised } from '@uptimo/domain/glossary';
import { plantGlossary } from '../plant/index.js';
import {
  READ_FIELDS,
  storedTextPage,
  storeReadings,
  type ReadingToStore,
  type StoredText,
} from './repo/reading.js';

/**
 * Reads floor text again with the plant's current glossary and stores the reading where it is missing or out of
 * date (ADR 0106). It serves history rows that were written before readings were stored, rows whose words changed
 * (the erasure of a name empties the reading), and every row after the glossary grows. The worker's own words are
 * never touched. Without `apply` nothing is written and the result says what a run would write; a run on rows that
 * are already up to date writes nothing.
 */
export interface RereadField {
  table: string;
  field: string;
  /** Rows that have words in this field. */
  rows: number;
  /** Rows with no stored reading. */
  unread: number;
  /** Rows whose stored reading differs from what the glossary says now. */
  stale: number;
}

export interface RereadTerm {
  term: string;
  /** How many of the texts to be written name this term. */
  texts: number;
  /** How the floor spelt it in those texts, each spelling with its count. */
  spellings: Record<string, number>;
}

export interface RereadResult {
  applied: boolean;
  fields: RereadField[];
  terms: RereadTerm[];
  /** Rows written (0 on a dry run). */
  written: number;
}

const PAGE = 500;

const sameList = (a: readonly string[] | null, b: readonly string[]): boolean =>
  a !== null && a.length === b.length && a.every((value, index) => value === b[index]);

/** Adds one text that is about to be written to the per-term counts. */
function countTerms(terms: Map<string, RereadTerm>, read: Normalised): void {
  for (const term of read.terms) {
    const entry = terms.get(term) ?? { term, texts: 0, spellings: {} };
    entry.texts += 1;
    terms.set(term, entry);
  }
  for (const word of read.words) {
    const entry = word.term === null ? undefined : terms.get(word.term);
    if (entry) entry.spellings[word.key] = (entry.spellings[word.key] ?? 0) + 1;
  }
}

/** The rows of one page whose stored reading is missing or differs from what the glossary says now. */
function pageToStore(
  page: readonly StoredText[],
  glossary: Glossary,
  count: RereadField,
  terms: Map<string, RereadTerm>,
): ReadingToStore[] {
  const toStore: ReadingToStore[] = [];
  for (const row of page) {
    const read = normaliseText(row.text, glossary);
    if (row.norm === read.normalised && sameList(row.terms, read.terms)) continue;
    if (row.norm === null) count.unread += 1;
    else count.stale += 1;
    toStore.push({
      id: row.id,
      text: row.text,
      was: row.norm,
      norm: read.normalised,
      terms: [...read.terms],
    });
    countTerms(terms, read);
  }
  return toStore;
}

export async function rereadFloorText(
  client: PoolClient,
  tenantId: string,
  options: { apply: boolean },
): Promise<RereadResult> {
  const glossary = await plantGlossary(client, tenantId);
  const terms = new Map<string, RereadTerm>();
  const result: RereadResult = { applied: options.apply, fields: [], terms: [], written: 0 };
  for (const field of READ_FIELDS) {
    const count: RereadField = {
      table: field.table,
      field: field.text,
      rows: 0,
      unread: 0,
      stale: 0,
    };
    let page = await storedTextPage(client, tenantId, field, { after: null, limit: PAGE });
    while (page.length > 0) {
      count.rows += page.length;
      const toStore = pageToStore(page, glossary, count, terms);
      if (options.apply) result.written += await storeReadings(client, tenantId, field, toStore);
      const after = (page.at(-1) as StoredText).id;
      page = await storedTextPage(client, tenantId, field, { after, limit: PAGE });
    }
    result.fields.push(count);
  }
  result.terms = [...terms.values()].sort(
    (a, b) => b.texts - a.texts || a.term.localeCompare(b.term),
  );
  return result;
}

/** The result as the lines the command prints. A spelling is a glossary word, never a name or a sentence. */
export function rereadLines(result: RereadResult): string[] {
  const todo = result.fields.reduce((sum, field) => sum + field.unread + field.stale, 0);
  const lines = result.fields.map(
    (f) =>
      `${f.table}.${f.field}: ${f.rows} rows with words, ${f.unread} not read yet, ${f.stale} out of date`,
  );
  for (const term of result.terms) {
    const spellings = Object.entries(term.spellings)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([spelling, n]) => `${spelling} ${n}`)
      .join(', ');
    lines.push(`  ${term.term}: ${term.texts} texts (${spellings})`);
  }
  if (todo === 0) lines.push('Every reading is up to date; nothing to write.');
  else if (result.applied) lines.push(`Wrote ${result.written} of ${todo} readings.`);
  else
    lines.push(`Dry run: ${todo} readings would be written. Run again with --apply to store them.`);
  return lines;
}
