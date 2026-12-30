import type { PoolClient } from 'pg';
import { PM_PLAN_COLUMNS, PM_PLAN_FROM, pmPlanRow, type PmPlan } from './records.js';
import type { Row, Store } from './plant-settings.js';

type Db = Pick<PoolClient, 'query'>;

/** The checklist is a JSON column: the driver would write a list as a Postgres array, so it goes in as text. */
const asStored = (values: Row): Row =>
  'checklist' in values ? { ...values, checklist: JSON.stringify(values.checklist ?? []) } : values;

/** The rows behind Settings > PM types (ADR 0278): the company's list, then the types made for one machine. */
export const pmTypeStore: Store = {
  all: async (tx) =>
    (await tx.query('SELECT * FROM pm_type ORDER BY (machine_id IS NOT NULL), lower(name), id'))
      .rows,
  one: async (tx, id) =>
    (await tx.query('SELECT * FROM pm_type WHERE id = $1 FOR UPDATE', [id])).rows[0],
  insert: async (tx, tenantId, values) => {
    const entries = Object.entries(asStored(values));
    const columns = ['tenant_id', ...entries.map(([column]) => column)].join(', ');
    const marks = [tenantId, ...entries].map((_, i) => `$${i + 1}`).join(', ');
    return (
      await tx.query(`INSERT INTO pm_type (${columns}) VALUES (${marks}) RETURNING *`, [
        tenantId,
        ...entries.map(([, value]) => value),
      ])
    ).rows[0];
  },
  update: async (tx, id, values) => {
    const entries = Object.entries(asStored(values));
    const sets = [...entries.map(([column], i) => `${column} = $${i + 2}`), 'updated_at = now()'];
    return (
      await tx.query(`UPDATE pm_type SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, [
        id,
        ...entries.map(([, value]) => value),
      ])
    ).rows[0];
  },
};

/** Whether a type covers a machine: made for it, or for its category. `t` is the type, `m` the machine. */
const COVERS = '(t.machine_id = m.id OR m.category = ANY(t.categories))';

/**
 * Gives every machine a row for each type that covers it and has none yet, in the caller's transaction. The first dates
 * of a type are spread over its first round, so a weekly PM on 36 machines does not fall on one day: the machines are
 * taken in code order and each row's clock is set so its first due day is its share of the interval from today. A type
 * that comes round every few days starts today on all of them. Nothing is ever removed here: a machine that leaves a
 * type keeps its row and its history, and `typedPmPlans` stops planning it. Returns how many rows were added.
 */
export async function syncPmTypePlans(tx: Db, tenantId: string): Promise<number> {
  const result = await tx.query(
    `INSERT INTO pm_plan (tenant_id, machine_id, pm_type_id, title, created_at)
     SELECT $1, w.machine_id, w.type_id, w.name,
            now() - make_interval(days => w.interval_days - CASE WHEN w.interval_days < 7 THEN 0
              ELSE 1 + ((w.place - 1) * w.interval_days / w.machines)::int END)
       FROM (
         SELECT m.id AS machine_id, t.id AS type_id, t.name, t.interval_days,
                row_number() OVER (PARTITION BY t.id ORDER BY m.code, m.id) AS place,
                count(*) OVER (PARTITION BY t.id) AS machines
           FROM pm_type t
           JOIN machine m ON m.tenant_id = t.tenant_id AND m.status <> 'scrapped' AND ${COVERS}
          WHERE t.tenant_id = $1 AND t.active
            AND NOT EXISTS (
              SELECT 1 FROM pm_plan p
               WHERE p.tenant_id = $1 AND p.machine_id = m.id AND p.pm_type_id = t.id)
       ) w
     ON CONFLICT DO NOTHING`,
    [tenantId],
  );
  return result.rowCount ?? 0;
}

/** A PM type as one machine runs it, with what the type itself says. */
export interface MachineTypedPlan extends PmPlan {
  machineId: string;
  type: NonNullable<PmPlan['type']>;
  /** The machine's own switch; `active` also needs the type's. */
  ownActive: boolean;
  offReason: string | null;
  onlyHere: boolean;
  standard: { intervalDays: number; standardMinutes: number | null };
}

function typedRow(row: Record<string, unknown>): MachineTypedPlan {
  const plan = pmPlanRow(row);
  return {
    ...plan,
    machineId: plan.machineId as string,
    type: plan.type as NonNullable<PmPlan['type']>,
    ownActive: row.own_active === true,
    offReason: (row.off_reason as string | null) ?? null,
    onlyHere: row.type_machine_id !== null,
    standard: {
      intervalDays: row.type_interval_days as number,
      standardMinutes: (row.type_standard_minutes as number | null) ?? null,
    },
  };
}

/**
 * The machines' PM types that are switched on and still cover them, by type name then machine code: the plant's live
 * ones, or those of the machines asked for, whose own switched-off ones come too, so a page can switch them back on.
 */
export async function typedPmPlans(
  tx: Db,
  tenantId: string,
  machineIds?: readonly string[],
): Promise<MachineTypedPlan[]> {
  const rows = (
    await tx.query(
      `SELECT ${PM_PLAN_COLUMNS}, p.active AS own_active, p.off_reason, t.machine_id AS type_machine_id,
              t.interval_days AS type_interval_days, t.standard_minutes AS type_standard_minutes
         FROM ${PM_PLAN_FROM}
         JOIN machine m ON m.tenant_id = p.tenant_id AND m.id = p.machine_id
        WHERE p.tenant_id = $1 AND t.id IS NOT NULL AND t.active AND m.status <> 'scrapped' AND ${COVERS}
          AND CASE WHEN $2::uuid[] IS NULL THEN p.active ELSE p.machine_id = ANY($2) END
        ORDER BY lower(t.name), t.id, m.code`,
      [tenantId, machineIds ?? null],
    )
  ).rows;
  return rows.map((row) => typedRow(row as Record<string, unknown>));
}

/** Every plan row of a PM type, switched off or not: what a figure of the full PM leaves out. */
export async function typedPmPlanIds(tx: Db, tenantId: string): Promise<string[]> {
  const rows = (
    await tx.query('SELECT id FROM pm_plan WHERE tenant_id = $1 AND pm_type_id IS NOT NULL', [
      tenantId,
    ])
  ).rows;
  return rows.map((row) => row.id as string);
}

/** What one machine does differently from its type; null puts a figure back to the type's. */
export interface MachineTypeChange {
  intervalDays?: number | null;
  standardMinutes?: number | null;
  active?: boolean;
  /** Why the machine is left out; taking it in again clears it. */
  offReason?: string | null;
}

export async function saveMachineTypeChange(
  tx: Db,
  planId: string,
  change: MachineTypeChange,
): Promise<void> {
  await tx.query(
    `UPDATE pm_plan SET
       interval_days = CASE WHEN $2 THEN $3::int ELSE interval_days END,
       standard_minutes = CASE WHEN $4 THEN $5::int ELSE standard_minutes END,
       active = COALESCE($6::boolean, active),
       off_reason = CASE WHEN $6 THEN NULL ELSE COALESCE($7, off_reason) END, updated_at = now()
     WHERE id = $1`,
    [
      planId,
      change.intervalDays !== undefined,
      change.intervalDays ?? null,
      change.standardMinutes !== undefined,
      change.standardMinutes ?? null,
      change.active ?? null,
      change.offReason ?? null,
    ],
  );
}

/** The day a machine's PM of a type was last done, as a file of plans says (company setup, ADR 0345). */
export async function setPlanLastDone(tx: Db, planId: string, day: string | null): Promise<void> {
  await tx.query('UPDATE pm_plan SET last_done_on = $2::date, updated_at = now() WHERE id = $1', [
    planId,
    day,
  ]);
}
