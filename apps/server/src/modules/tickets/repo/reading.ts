import type { PoolClient } from 'pg';
import { normaliseText, type Glossary } from '@uptimo/domain/glossary';

/**
 * What the glossary makes of one line of floor text (ADR 0106): the sentence with every known spelling folded into
 * its term, and the distinct terms found. Stored beside the worker's own words, which are never changed.
 */
export interface Reading {
  norm: string;
  terms: string[];
}

export function readingOf(text: string, glossary: Glossary): Reading {
  const read = normaliseText(text, glossary);
  return { norm: read.normalised, terms: [...read.terms] };
}

/** The two stored values of a field's reading, in column order; both NULL when the field itself is empty. */
export function readingValues(
  text: string | null,
  glossary: Glossary,
): [string | null, string[] | null] {
  if (text === null) return [null, null];
  const reading = readingOf(text, glossary);
  return [reading.norm, reading.terms];
}

/** One free-text field that carries a stored reading. The names are fixed here; none comes from a caller. */
export interface ReadField {
  table: 'ticket' | 'breakdown_report';
  text: 'problem' | 'corrective_action' | 'root_cause';
  norm: 'problem_norm' | 'action_norm' | 'cause_norm';
  terms: 'problem_terms' | 'action_terms' | 'cause_terms';
}

export const READ_FIELDS: readonly ReadField[] = [
  { table: 'ticket', text: 'problem', norm: 'problem_norm', terms: 'problem_terms' },
  { table: 'breakdown_report', text: 'problem', norm: 'problem_norm', terms: 'problem_terms' },
  {
    table: 'breakdown_report',
    text: 'corrective_action',
    norm: 'action_norm',
    terms: 'action_terms',
  },
  { table: 'breakdown_report', text: 'root_cause', norm: 'cause_norm', terms: 'cause_terms' },
];

export interface StoredText {
  id: string;
  text: string;
  norm: string | null;
  terms: string[] | null;
}

/** The next page of a field's rows that have words, in id order. */
export async function storedTextPage(
  client: PoolClient,
  tenantId: string,
  field: ReadField,
  page: { after: string | null; limit: number },
): Promise<StoredText[]> {
  const result = await client.query(
    `SELECT id, ${field.text} AS text, ${field.norm} AS norm, ${field.terms} AS terms FROM ${field.table}
       WHERE tenant_id = $1 AND ${field.text} IS NOT NULL AND ($2::uuid IS NULL OR id > $2)
       ORDER BY id LIMIT $3`,
    [tenantId, page.after, page.limit],
  );
  return result.rows as StoredText[];
}

/** A reading to store, with the row's words and the reading it had when this run read it (`was`). */
export type ReadingToStore = Reading & { id: string; text: string; was: string | null };

/**
 * Stores new readings. A row is left alone when its words changed since this run read them (the trigger of 0041 has
 * already emptied its reading) or when another run stored a reading meanwhile; the next run settles it. Returns how
 * many rows were written.
 */
export async function storeReadings(
  client: PoolClient,
  tenantId: string,
  field: ReadField,
  rows: readonly ReadingToStore[],
): Promise<number> {
  if (rows.length === 0) return 0;
  const result = await client.query(
    `UPDATE ${field.table} t SET ${field.norm} = v.norm,
         ${field.terms} = ARRAY(SELECT jsonb_array_elements_text(v.terms))
       FROM jsonb_to_recordset($2::jsonb) AS v(id uuid, text text, was text, norm text, terms jsonb)
       WHERE t.tenant_id = $1 AND t.id = v.id AND t.${field.text} = v.text
         AND t.${field.norm} IS NOT DISTINCT FROM v.was`,
    [tenantId, JSON.stringify(rows)],
  );
  return result.rowCount ?? 0;
}
