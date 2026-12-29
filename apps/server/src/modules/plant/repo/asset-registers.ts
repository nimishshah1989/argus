import type { PoolClient } from 'pg';
import type { Store } from './plant-settings.js';
import { SERVICE_COLUMNS, insertAssetRow, type AssetKind } from './records.js';

/**
 * The register rows the generated `/settings/registers` screen reads and writes (ticket 51a, R6/R7). It shares the
 * one INSERT and column list with the 46b write seam (`records.ts`); `remove` is what `active: false` does (the row
 * goes, the audit keeps what it held, R7).
 */

type Db = Pick<PoolClient, 'query'>;
type Row = Record<string, unknown>;

/** The one ordering: kind, then the watch day (`due_on` wins over `ends_on`), undated last, then id. */
const ORDER = 'ORDER BY kind, COALESCE(due_on, ends_on) NULLS LAST, id';

/** A stored column's value, or null when the form left it out. */
const orNull = <T>(values: Row, column: string): T | null =>
  (values[column] as T | null | undefined) ?? null;

/** A resource's camelCase field value as the draft `insertAssetRow` takes it. */
const inputOf = (values: Row) => ({
  kind: values.kind as AssetKind,
  machineId: orNull<string>(values, 'machine_id'),
  vendor: orNull<string>(values, 'vendor'),
  reference: orNull<string>(values, 'reference'),
  startsOn: orNull<string>(values, 'starts_on'),
  endsOn: orNull<string>(values, 'ends_on'),
  dueOn: orNull<string>(values, 'due_on'),
  leadDays: (values.lead_days as number | undefined) ?? 0,
  ownerPersonId: orNull<string>(values, 'owner_person_id'),
  notes: orNull<string>(values, 'notes'),
  serviceTypeId: orNull<string>(values, 'service_type_id'),
  months: orNull<number>(values, 'months'),
  contractId: orNull<string>(values, 'contract_id'),
  notRenewing: values.not_renewing === true,
});

/**
 * The plant's register rows as the engine reads them (51c, R12): the note carries the AMC type, the legal
 * name/form and the not-renewing flag back, and `ends_on`/`due_on` are the stored days the reminder and the
 * sheets print. Every column the engine needs, tenant-scoped like every other store read.
 */
export async function assetRegistersForEngine(tx: Db, tenantId: string): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT a.id, a.kind, a.machine_id, a.vendor, a.reference, a.starts_on::text AS starts_on,
              a.ends_on::text AS ends_on, a.due_on::text AS due_on, a.lead_days, a.notes,
              a.months, a.not_renewing, t.name AS type_name, t.form AS type_form
         FROM asset_register a LEFT JOIN service_type t ON t.id = a.service_type_id
        WHERE a.tenant_id = $1
        ORDER BY a.kind, COALESCE(a.due_on, a.ends_on) NULLS LAST, a.id`,
      [tenantId],
    )
  ).rows as Row[];
}

/** Contracts and tests (ADR 0344): every line with its type, soonest first, and the machines not scrapped. */
export async function serviceExpiryRows(tx: Db): Promise<{ machines: Row[]; lines: Row[] }> {
  const machines = (
    await tx.query("SELECT id, code FROM machine WHERE status <> 'scrapped' ORDER BY code, id")
  ).rows as Row[];
  const lines = (
    await tx.query(
      `SELECT a.id, a.kind, a.machine_id, a.vendor, a.ends_on::text AS ends_on, a.due_on::text AS due_on,
              a.lead_days, a.notes, a.not_renewing, t.name AS type_name, t.form AS type_form
         FROM asset_register a LEFT JOIN service_type t ON t.id = a.service_type_id
        ORDER BY COALESCE(a.due_on, a.ends_on) NULLS LAST, a.kind, a.id`,
    )
  ).rows as Row[];
  return { machines, lines };
}

export const registerStore: Store = {
  /** `machineId` keeps one machine's lines and every line sharing a contract with them (the machine page card). */
  async all(tx, filter) {
    const machineId = filter?.machineId as string | undefined;
    if (!machineId)
      return (await tx.query(`SELECT ${SERVICE_COLUMNS} FROM asset_register ${ORDER}`))
        .rows as Row[];
    return (
      await tx.query(
        `SELECT ${SERVICE_COLUMNS} FROM asset_register
          WHERE machine_id = $1
             OR contract_id IN (SELECT contract_id FROM asset_register WHERE machine_id = $1 AND contract_id IS NOT NULL)
          ${ORDER}`,
        [machineId],
      )
    ).rows as Row[];
  },
  async one(tx, id) {
    return (
      await tx.query(`SELECT ${SERVICE_COLUMNS} FROM asset_register WHERE id = $1 FOR UPDATE`, [id])
    ).rows[0] as Row | undefined;
  },
  async insert(tx, tenantId, values) {
    return insertAssetRow(tx, tenantId, inputOf(values));
  },
  async update(tx, id, values) {
    const sets = Object.keys(values).map((column, index) => `${column} = $${index + 2}`);
    return (
      await tx.query(
        `UPDATE asset_register SET ${[...sets, 'updated_at = now()'].join(', ')}
          WHERE id = $1 RETURNING ${SERVICE_COLUMNS}`,
        [id, ...Object.values(values)],
      )
    ).rows[0] as Row;
  },
  async remove(tx: Db, id: string) {
    await tx.query('DELETE FROM asset_register WHERE id = $1', [id]);
  },
};

/** One row whose notice window is open: the job tells its owner (R8–R10). */
export interface DueRegisterItem {
  id: string;
  ownerPersonId: string;
  /** `due_on ?? ends_on`, the day the notice names; `YYYY-MM-DD` in the plant's calendar. */
  watchOn: string;
  leadDays: number;
}

/**
 * The plant's rows due a notice on `today`, the rule behind the `register.due` job (R8, R11): an owner, a watch date
 * (`due_on ?? ends_on`, never `starts_on`), and a window that opened inclusive at `watchOn − lead_days`. There is no
 * upper bound, so an overdue row still answers; the caller's dedupe key makes it one message per item per date.
 */
export async function dueRegisterItems(
  tx: Db,
  tenantId: string,
  today: string,
): Promise<DueRegisterItem[]> {
  return (
    await tx.query(
      `SELECT id, owner_person_id AS "ownerPersonId", COALESCE(due_on, ends_on)::text AS "watchOn",
              lead_days AS "leadDays"
         FROM asset_register
        WHERE tenant_id = $1 AND owner_person_id IS NOT NULL
          AND COALESCE(due_on, ends_on) IS NOT NULL
          AND COALESCE(due_on, ends_on) - lead_days <= $2::date
        ORDER BY COALESCE(due_on, ends_on), id`,
      [tenantId, today],
    )
  ).rows as DueRegisterItem[];
}
