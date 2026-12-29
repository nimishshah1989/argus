import type { PoolClient } from 'pg';
import {
  DEFAULT_SERVICE_TYPES,
  REGISTER_LEAD_DAYS,
  SERVICE_GROUPS,
  kindsOfGroup,
  type ServiceGroup,
  type ServiceRemindReply,
} from '@uptimo/shared';
import type { Store } from './plant-settings.js';

/**
 * The company's service types and the three reminder windows of Settings > Services (ADR 0343, migration 0153).
 * Types are switched off, never deleted, so a company with no row at all has never been given its defaults.
 */

type Db = Pick<PoolClient, 'query'>;
type Row = Record<string, unknown>;

const TYPE_COLUMNS = 'id, kind, name, form, months, active';
const KIND_ORDER =
  "CASE kind WHEN 'amc' THEN 0 WHEN 'warranty' THEN 1 WHEN 'legal' THEN 2 ELSE 3 END";

/** The four AMC types of the plant's old tool, written once for a company that has no type yet. */
export async function ensureServiceTypeDefaults(tx: Db, who: { tenantId: string }): Promise<void> {
  const any = (
    await tx.query('SELECT 1 FROM service_type WHERE tenant_id = $1 LIMIT 1', [who.tenantId])
  ).rowCount;
  if (any) return;
  for (const type of DEFAULT_SERVICE_TYPES)
    await tx.query(
      `INSERT INTO service_type (tenant_id, kind, name) VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id, kind, lower(btrim(name))) DO NOTHING`,
      [who.tenantId, type.kind, type.name],
    );
}

export const serviceTypeStore: Store = {
  all: async (tx) =>
    (
      await tx.query(
        `SELECT ${TYPE_COLUMNS} FROM service_type ORDER BY ${KIND_ORDER}, created_at, lower(name), id`,
      )
    ).rows as Row[],
  one: async (tx, id) =>
    (await tx.query(`SELECT ${TYPE_COLUMNS} FROM service_type WHERE id = $1 FOR UPDATE`, [id]))
      .rows[0] as Row | undefined,
  insert: async (tx, tenantId, values) => {
    const entries = Object.entries(values);
    const columns = ['tenant_id', ...entries.map(([column]) => column)].join(', ');
    const marks = [tenantId, ...entries].map((_, i) => `$${i + 1}`).join(', ');
    return (
      await tx.query(
        `INSERT INTO service_type (${columns}) VALUES (${marks}) RETURNING ${TYPE_COLUMNS}`,
        [tenantId, ...entries.map(([, value]) => value)],
      )
    ).rows[0] as Row;
  },
  update: async (tx, id, values) => {
    const entries = Object.entries(values);
    const sets = [...entries.map(([column], i) => `${column} = $${i + 2}`), 'updated_at = now()'];
    return (
      await tx.query(
        `UPDATE service_type SET ${sets.join(', ')} WHERE id = $1 RETURNING ${TYPE_COLUMNS}`,
        [id, ...entries.map(([, value]) => value)],
      )
    ).rows[0] as Row;
  },
};

/** One type of this company, or undefined (row security hides every other company's). */
export async function serviceTypeById(tx: Db, id: string): Promise<Row | undefined> {
  return (await tx.query(`SELECT ${TYPE_COLUMNS} FROM service_type WHERE id = $1`, [id]))
    .rows[0] as Row | undefined;
}

/** Whether another type of the same kind already has this name (letter case and spaces ignored). */
export async function serviceTypeNameTaken(
  tx: Db,
  kind: string,
  name: string,
  exceptId: string | null,
): Promise<boolean> {
  return Boolean(
    (
      await tx.query(
        `SELECT 1 FROM service_type WHERE kind = $1 AND lower(btrim(name)) = lower(btrim($2))
            AND ($3::uuid IS NULL OR id <> $3::uuid)`,
        [kind, name, exceptId],
      )
    ).rowCount,
  );
}

const remindKey = (group: ServiceGroup): string => `services.remind.${group}`;

/** The three reminder windows, the platform's 15 days where the company never set one. */
export async function serviceRemindDays(tx: Db): Promise<ServiceRemindReply> {
  const rows = (await tx.query("SELECT key, value FROM setting WHERE key LIKE 'services.remind.%'"))
    .rows as Array<{ key: string; value: unknown }>;
  const stored = new Map(rows.map((row) => [row.key, Number(row.value)]));
  const days = (group: ServiceGroup) => {
    const value = stored.get(remindKey(group));
    return value !== undefined && Number.isInteger(value) ? value : REGISTER_LEAD_DAYS;
  };
  return Object.fromEntries(SERVICE_GROUPS.map((g) => [g, days(g)])) as ServiceRemindReply;
}

/**
 * Sets one heading's window and writes it on every line of that heading, so the Action Center and the owner's notice
 * read one number. Returns the setting row (the audit names it) and how many lines changed.
 */
export async function saveServiceRemind(
  tx: Db,
  tenantId: string,
  group: ServiceGroup,
  days: number,
): Promise<{ settingId: string; before: number | null; lines: number }> {
  const key = remindKey(group);
  const before = (await tx.query('SELECT value FROM setting WHERE key = $1', [key])).rows[0] as
    { value: unknown } | undefined;
  const saved = (
    await tx.query(
      `INSERT INTO setting (tenant_id, key, value) VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
       RETURNING id`,
      [tenantId, key, JSON.stringify(days)],
    )
  ).rows[0] as { id: string };
  const lines = await tx.query(
    `UPDATE asset_register SET lead_days = $1, updated_at = now()
      WHERE kind = ANY($2::text[]) AND lead_days <> $1`,
    [days, kindsOfGroup(group)],
  );
  return {
    settingId: saved.id,
    before: before ? Number(before.value) : null,
    lines: lines.rowCount ?? 0,
  };
}

/** The ids of every line saved with this one as a contract, this one included; just this one when it has none. */
export async function contractLineIds(tx: Db, id: string): Promise<string[]> {
  const rows = (
    await tx.query(
      `SELECT b.id FROM asset_register a
         JOIN asset_register b ON b.id = a.id OR (a.contract_id IS NOT NULL AND b.contract_id = a.contract_id)
        WHERE a.id = $1 ORDER BY b.created_at, b.id`,
      [id],
    )
  ).rows as Array<{ id: string }>;
  return rows.map((row) => row.id);
}

/** Puts rows on one contract (a new line saved for several machines). */
export async function linkContract(
  tx: Db,
  ids: readonly string[],
  contractId: string,
): Promise<void> {
  await tx.query('UPDATE asset_register SET contract_id = $2 WHERE id = ANY($1::uuid[])', [
    ids,
    contractId,
  ]);
}
