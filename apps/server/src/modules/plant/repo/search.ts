import type { PoolClient } from 'pg';
import { searchRank } from '@uptimo/domain/search';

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
  /** Letters and digits only, no leading zeros ("vc32" for "VC-032"); empty when the text has none. */
  bare: string;
  /** Each typed word as a `like`, so words match in any order ("pump hydraulic"). */
  words: string[];
  /** The text as typed, trimmed. */
  text: string;
}

/** `%`, `_` and `\` typed by a person are text, never a pattern. */
export function searchTerms(q: string): SearchTerms {
  const lower = q.trim().toLowerCase();
  const like = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return {
    like: like(lower),
    bare: lower.replace(/[^a-z0-9]/g, '').replace(/(^|\D)0+(?=\d)/g, '$1'),
    words: lower.split(/\s+/).filter(Boolean).map(like),
    text: q.trim(),
  };
}

/**
 * Machines that match the text the way every Uptimo search does (ADR 0353): the code however it is typed ("vc10",
 * "VC 010"), make, model, category or cell, words in any order, a small typing mistake in a word allowed. The code
 * that is the text comes first, then codes that start with it, then codes that hold it, then the rest; within each,
 * shorter codes first (VC-2 before VC-10), then in code order. A plant has hundreds of machines, not millions, so the
 * list is read whole and ranked here. Scrapped machines are found too: their history stays readable.
 */
export async function searchMachines(
  tx: Db,
  tenantId: string,
  terms: SearchTerms,
  limit: number,
): Promise<MachineSearchRow[]> {
  const rows: MachineSearchRow[] = (
    await tx.query(
      `SELECT id, code, make, model, category, cell, status FROM machine
        WHERE tenant_id = $1 ORDER BY length(code), code`,
      [tenantId],
    )
  ).rows;
  return searchRank(rows, terms.text, (m) => [m.code, m.make, m.model, m.category, m.cell]).slice(
    0,
    limit,
  );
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
