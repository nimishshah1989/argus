import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

export interface MachineSearchRow {
  id: string;
  code: string;
  make: string | null;
  model: string | null;
  category: string | null;
  cell: string | null;
  status: 'active' | 'idle' | 'scrapped';
}

/** What was typed, as SQL matches it: `like` for whole words in any field, `bare` for a code typed without its dash. */
export interface SearchTerms {
  /** Lower-cased, with LIKE's own characters escaped and a `%` either side. */
  like: string;
  /** Letters and digits only ("vc32" for "VC-32"); empty when the text has none. */
  bare: string;
}

/** `%`, `_` and `\` typed by a person are text, never a pattern. */
export function searchTerms(q: string): SearchTerms {
  const lower = q.trim().toLowerCase();
  return {
    like: `%${lower.replace(/[\\%_]/g, (c) => `\\${c}`)}%`,
    bare: lower.replace(/[^a-z0-9]/g, ''),
  };
}

/**
 * Machines whose code, make, model, category or cell holds the text. A code is also matched without its punctuation,
 * so "32" and "vc32" both find VC-32. The code that is the text comes first, then codes that start with it, then
 * codes that hold it, then the rest; within each, shorter codes first (VC-2 before VC-10), then in code order. Scrapped machines are found too: their history stays readable.
 */
export async function searchMachines(
  tx: Db,
  tenantId: string,
  terms: SearchTerms,
  limit: number,
): Promise<MachineSearchRow[]> {
  return (
    await tx.query(
      `WITH m AS (
         SELECT id, code, make, model, category, cell, status,
                regexp_replace(lower(code), '[^a-z0-9]', '', 'g') AS bare
           FROM machine WHERE tenant_id = $1
       )
       SELECT id, code, make, model, category, cell, status FROM m
        WHERE ($3 <> '' AND bare LIKE '%' || $3 || '%')
           OR lower(concat_ws(' ', code, make, model, category, cell)) LIKE $2 ESCAPE '\\'
        ORDER BY CASE WHEN $3 <> '' AND bare = $3 THEN 0
                      WHEN $3 <> '' AND bare LIKE $3 || '%' THEN 1
                      WHEN $3 <> '' AND bare LIKE '%' || $3 || '%' THEN 2
                      ELSE 3 END,
                 length(code), code
        LIMIT $4`,
      [tenantId, terms.like, terms.bare, limit],
    )
  ).rows;
}

/** The codes of the given machines, for a reply that names a ticket's machine. */
export async function machineCodes(
  tx: Db,
  tenantId: string,
  ids: readonly string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows: { id: string; code: string }[] = (
    await tx.query('SELECT id, code FROM machine WHERE tenant_id = $1 AND id = ANY($2::uuid[])', [
      tenantId,
      ids,
    ])
  ).rows;
  return new Map(rows.map((row) => [row.id, row.code]));
}

/** The machines in the given segments (by segment code), id to machine code. */
export async function machineCodesInSegments(
  tx: Db,
  tenantId: string,
  segments: readonly string[],
): Promise<Map<string, string>> {
  if (segments.length === 0) return new Map();
  const rows: { id: string; code: string }[] = (
    await tx.query(
      `SELECT m.id, m.code FROM machine m JOIN segment s ON s.id = m.segment_id
        WHERE m.tenant_id = $1 AND s.code = ANY($2::text[])`,
      [tenantId, segments],
    )
  ).rows;
  return new Map(rows.map((row) => [row.id, row.code]));
}
