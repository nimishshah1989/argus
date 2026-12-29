import type { PoolClient } from 'pg';
import type { SpareFilter } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** A spare as stored, with the sum of the lines that still count against its file figure (`used`). */
export interface SpareRow {
  id: string;
  code: string;
  name: string;
  nameGu: string | null;
  nameHi: string | null;
  unit: string;
  critical: boolean;
  criticalDecidedAt: Date | null;
  aliases: string[];
  minQty: number | null;
  unitCost: number | null;
  fileQty: number | null;
  fileAsOf: Date | null;
  used: number;
  pending: boolean;
  active: boolean;
}

export interface LineRow {
  id: string;
  ticketId: string;
  spareId: string;
  code: string;
  name: string;
  unit: string;
  pending: boolean;
  qty: number;
  unitCost: number | null;
  issuedAt: Date;
  issuedByPersonId: string | null;
  exportedAt: Date | null;
  voidedAt: Date | null;
  overrideReason: string | null;
}

/**
 * ADR 0090, point 3, in one place: a line counts against the file's figure unless it is voided or the stores were
 * sent it before the figure was taken (only then can SAP's figure already contain it).
 */
const USED = `COALESCE((SELECT sum(i.qty) FROM spare_issue i
   WHERE i.spare_id = s.id AND i.voided_at IS NULL
     AND (s.stock_as_of IS NULL OR i.exported_at IS NULL OR i.exported_at > s.stock_as_of)), 0)`;

const SPARE = `s.id, s.code, s.name, s.name_gu, s.name_hi, s.unit, s.critical, s.critical_decided_at, s.aliases,
  s.min_qty::float8 AS min_qty, s.unit_cost::float8 AS unit_cost, s.stock_qty::float8 AS stock_qty, s.stock_as_of,
  s.pending, s.active, ${USED}::float8 AS used`;

export const LINE = `i.id, i.ticket_id, i.spare_id, s.code, s.name, s.unit, s.pending, i.qty::float8 AS qty,
  i.unit_cost::float8 AS unit_cost, i.issued_at, i.issued_by_person_id, i.exported_at, i.voided_at, i.override_reason`;

type Raw = Record<string, unknown>;
const date = (value: unknown): Date | null => (value === null ? null : new Date(value as string));
const num = (value: unknown): number | null => (value === null ? null : Number(value));

function spareOf(row: Raw): SpareRow {
  return {
    id: row.id as string,
    code: row.code as string,
    name: row.name as string,
    nameGu: row.name_gu as string | null,
    nameHi: row.name_hi as string | null,
    unit: row.unit as string,
    critical: row.critical as boolean,
    criticalDecidedAt: date(row.critical_decided_at),
    aliases: row.aliases as string[],
    minQty: num(row.min_qty),
    unitCost: num(row.unit_cost),
    fileQty: num(row.stock_qty),
    fileAsOf: date(row.stock_as_of),
    used: Number(row.used),
    pending: row.pending as boolean,
    active: row.active as boolean,
  };
}

export function lineOf(row: Raw): LineRow {
  return {
    id: row.id as string,
    ticketId: row.ticket_id as string,
    spareId: row.spare_id as string,
    code: row.code as string,
    name: row.name as string,
    unit: row.unit as string,
    pending: row.pending as boolean,
    qty: Number(row.qty),
    unitCost: num(row.unit_cost),
    issuedAt: new Date(row.issued_at as string),
    issuedByPersonId: row.issued_by_person_id as string | null,
    exportedAt: date(row.exported_at),
    voidedAt: date(row.voided_at),
    overrideReason: row.override_reason as string | null,
  };
}

/** `%` and `_` typed by a person are letters, not wildcards. */
const likeText = (text: string): string => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

// Rounded as `stockNow` rounds it, so the low list and its count hold exactly the spares a reply marks low.
const LOW =
  'v.stock_qty IS NOT NULL AND v.min_qty IS NOT NULL AND round((v.stock_qty - v.used)::numeric, 3) <= v.min_qty';

/**
 * One writer of spare identity at a time, per plant: a code, a name or another spelling is checked and then written,
 * and two requests that both check before either writes would both pass. Held to the end of the transaction. Never
 * asked for while a spare row is already held: whoever needs both takes this first, so it cannot close a deadlock.
 */
export async function lockSpareNames(tx: Db, tenantId: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `${tenantId}/spares:names`,
  ]);
}
const FILTERS: Record<SpareFilter, string> = {
  all: 'NOT v.pending',
  low: `NOT v.pending AND ${LOW}`,
  critical: 'v.critical',
  pending: 'v.pending',
};

/**
 * The switched-on spares that match the typed text, a page of them (ADR 0353): the code however it is typed ("brg6205"
 * finds BRG-6205), or every typed word somewhere in the code, any name or any other spelling, in any order. The code
 * that is the text comes first, then by name.
 */
export async function listSpares(
  tx: Db,
  input: { q: string; filter: SpareFilter; limit: number },
): Promise<SpareRow[]> {
  const q = input.q.trim();
  const bare = q.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).map(likeText);
  const result = await tx.query(
    `WITH s0 AS (SELECT ${SPARE} FROM spare s WHERE s.active),
          v AS (SELECT s0.*, regexp_replace(lower(s0.code), '[^[:alnum:]]', '', 'g') AS bare,
                       lower(concat_ws(' ', s0.code, s0.name, s0.name_gu, s0.name_hi, array_to_string(s0.aliases, ' '))) AS hay
                  FROM s0)
     SELECT * FROM v
      WHERE ${FILTERS[input.filter]}
        AND ($1 = '' OR ($4 <> '' AND v.bare LIKE '%' || $4 || '%')
             OR NOT EXISTS (SELECT 1 FROM unnest($2::text[]) x WHERE v.hay NOT LIKE x ESCAPE '\\'))
      ORDER BY (v.bare = $4) DESC, v.name, v.code
      LIMIT $3`,
    [q, words, input.limit, bare],
  );
  return result.rows.map(spareOf);
}

export async function spareCounts(tx: Db): Promise<{
  all: number;
  low: number;
  critical: number;
  pending: number;
  stockAsOf: Date | null;
}> {
  const result = await tx.query(
    `WITH v AS (SELECT ${SPARE} FROM spare s WHERE s.active)
     SELECT count(*) FILTER (WHERE ${FILTERS.all})::int AS "all", count(*) FILTER (WHERE ${FILTERS.low})::int AS low,
            count(*) FILTER (WHERE ${FILTERS.critical})::int AS critical,
            count(*) FILTER (WHERE ${FILTERS.pending})::int AS pending, max(v.stock_as_of) AS stock_as_of
       FROM v`,
  );
  const row = result.rows[0] as Raw;
  return {
    all: row.all as number,
    low: row.low as number,
    critical: row.critical as number,
    pending: row.pending as number,
    stockAsOf: date(row.stock_as_of),
  };
}

/** One spare; `lock` holds its row so two lines cannot both take the last piece. */
export async function spareById(tx: Db, id: string, lock = false): Promise<SpareRow | undefined> {
  if (lock) await tx.query('SELECT 1 FROM spare WHERE id = $1 FOR UPDATE', [id]);
  const result = await tx.query(`SELECT ${SPARE} FROM spare s WHERE s.id = $1`, [id]);
  return result.rows[0] ? spareOf(result.rows[0] as Raw) : undefined;
}

export async function sparesByIds(tx: Db, ids: readonly string[]): Promise<SpareRow[]> {
  if (ids.length === 0) return [];
  const result = await tx.query(`SELECT ${SPARE} FROM spare s WHERE s.id = ANY($1::uuid[])`, [ids]);
  return result.rows.map(spareOf);
}

/** Every spare of the plant by its code in lower case: what a stock file is compared with. */
export async function sparesByCode(tx: Db): Promise<Map<string, SpareRow>> {
  const result = await tx.query(`SELECT ${SPARE} FROM spare s`);
  return new Map(
    result.rows.map((row) => [(row.code as string).toLowerCase(), spareOf(row as Raw)]),
  );
}

/** The switched-on spare that carries this spelling as its name, its code or one of its other spellings. */
export async function spareBySpelling(tx: Db, spelling: string): Promise<SpareRow | undefined> {
  const key = spelling.trim().toLowerCase();
  const result = await tx.query(
    `SELECT ${SPARE} FROM spare s
      WHERE s.active AND (lower(s.name) = $1 OR lower(s.code) = $1 OR s.aliases @> ARRAY[$1])
      ORDER BY (lower(s.code) = $1) DESC, s.pending, s.created_at LIMIT 1`,
    [key],
  );
  return result.rows[0] ? spareOf(result.rows[0] as Raw) : undefined;
}

/**
 * The switched-on spare, other than `exceptId`, that already holds one of these spellings as its code, its name or
 * another spelling (a typed name is looked up in all three); undefined when free.
 */
export async function spellingOwner(
  tx: Db,
  spellings: readonly string[],
  exceptId: string | null,
): Promise<{ code: string; spelling: string } | undefined> {
  const keys = spellings.map((s) => s.trim().toLowerCase());
  const result = await tx.query(
    `SELECT s.code, k AS spelling FROM spare s, unnest($1::text[]) k
      WHERE s.active AND ($2::uuid IS NULL OR s.id <> $2)
        AND (lower(s.code) = k OR lower(s.name) = k OR s.aliases @> ARRAY[k]) LIMIT 1`,
    [keys, exceptId],
  );
  return result.rows[0] as { code: string; spelling: string } | undefined;
}

export async function insertSpare(
  tx: Db,
  input: {
    tenantId: string;
    code: string;
    name: string;
    unit: string;
    minQty: number | null;
    pending: boolean;
  },
): Promise<string | null> {
  const result = await tx.query(
    `INSERT INTO spare (tenant_id, code, name, unit, min_qty, pending) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (tenant_id, code) DO NOTHING RETURNING id`,
    [input.tenantId, input.code, input.name, input.unit, input.minQty, input.pending],
  );
  return (result.rows[0]?.id as string | undefined) ?? null;
}

const PATCH_COLUMNS: Record<string, string> = {
  code: 'code',
  name: 'name',
  nameGu: 'name_gu',
  nameHi: 'name_hi',
  unit: 'unit',
  minQty: 'min_qty',
  aliases: 'aliases',
  active: 'active',
  pending: 'pending',
  critical: 'critical',
  criticalDecidedAt: 'critical_decided_at',
  criticalDecidedByPersonId: 'critical_decided_by_person_id',
  mergedIntoId: 'merged_into_id',
};

/** Sets the named columns of one spare. The names come from code, never from a request. */
export async function updateSpare(
  tx: Db,
  id: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const keys = Object.keys(patch).filter((key) => patch[key] !== undefined);
  if (keys.length === 0) return;
  const sets = keys.map((key, i) => {
    const column = PATCH_COLUMNS[key];
    if (!column) throw new Error(`spare has no column for ${key}`);
    return `${column} = $${i + 2}`;
  });
  await tx.query(`UPDATE spare SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, [
    id,
    ...keys.map((key) => patch[key]),
  ]);
}

/** Whether another spare of the plant already has this code, whatever the capitals. */
export async function codeTaken(tx: Db, code: string, exceptId: string | null): Promise<boolean> {
  const result = await tx.query(
    'SELECT 1 FROM spare WHERE lower(code) = lower($1) AND ($2::uuid IS NULL OR id <> $2) LIMIT 1',
    [code, exceptId],
  );
  return result.rows.length > 0;
}

// A job's lines --------------------------------------------------------------------------------------------------------

export async function insertLine(
  tx: Db,
  input: {
    id: string | null;
    tenantId: string;
    spareId: string;
    ticketId: string;
    qty: number;
    unitCost: number | null;
    personId: string | null;
    overrideReason: string | null;
  },
): Promise<string | null> {
  const result = await tx.query(
    `INSERT INTO spare_issue (id, tenant_id, spare_id, ticket_id, qty, unit_cost, issued_by_person_id, override_reason)
     VALUES (COALESCE($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (id) DO NOTHING RETURNING id`,
    [
      input.id,
      input.tenantId,
      input.spareId,
      input.ticketId,
      input.qty,
      input.unitCost,
      input.personId,
      input.overrideReason,
    ],
  );
  return (result.rows[0]?.id as string | undefined) ?? null;
}

export async function lineById(tx: Db, id: string, lock = false): Promise<LineRow | undefined> {
  const result = await tx.query(
    `SELECT ${LINE} FROM spare_issue i JOIN spare s ON s.id = i.spare_id WHERE i.id = $1${lock ? ' FOR UPDATE OF i' : ''}`,
    [id],
  );
  return result.rows[0] ? lineOf(result.rows[0] as Raw) : undefined;
}

export async function linesOfTicket(tx: Db, ticketId: string): Promise<LineRow[]> {
  const result = await tx.query(
    `SELECT ${LINE} FROM spare_issue i JOIN spare s ON s.id = i.spare_id
      WHERE i.ticket_id = $1 ORDER BY i.issued_at, i.id`,
    [ticketId],
  );
  return result.rows.map(lineOf);
}

export async function voidLine(tx: Db, id: string): Promise<void> {
  await tx.query(
    'UPDATE spare_issue SET voided_at = clock_timestamp(), updated_at = now() WHERE id = $1',
    [id],
  );
}

/** The lines of a period that were not voided, for the analysis and the critical list. */
export async function linesBetween(tx: Db, from: Date, to: Date): Promise<LineRow[]> {
  const result = await tx.query(
    `SELECT ${LINE} FROM spare_issue i JOIN spare s ON s.id = i.spare_id
      WHERE i.voided_at IS NULL AND i.issued_at >= $1 AND i.issued_at < $2 ORDER BY i.issued_at, i.id`,
    [from, to],
  );
  return result.rows.map(lineOf);
}

export async function lineCountsBySpare(
  tx: Db,
  spareIds: readonly string[],
): Promise<Map<string, number>> {
  if (spareIds.length === 0) return new Map();
  const result = await tx.query(
    `SELECT spare_id, count(*)::int AS n FROM spare_issue
      WHERE spare_id = ANY($1::uuid[]) AND voided_at IS NULL GROUP BY spare_id`,
    [spareIds],
  );
  return new Map(result.rows.map((row) => [row.spare_id as string, row.n as number]));
}

/** A typed name turned out to be a spare of the master: its lines are that spare's lines from now on. */
export async function moveLines(tx: Db, fromSpareId: string, toSpareId: string): Promise<number> {
  const result = await tx.query(
    'UPDATE spare_issue SET spare_id = $2, updated_at = now() WHERE spare_id = $1',
    [fromSpareId, toSpareId],
  );
  return result.rowCount ?? 0;
}
