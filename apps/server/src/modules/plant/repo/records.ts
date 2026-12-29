import type { PoolClient } from 'pg';
import type { PmDoneBy } from '@uptimo/shared/pm-types';

type Db = Pick<PoolClient, 'query'>;

export type AssetKind = 'amc' | 'warranty' | 'legal' | 'calibration';

export interface PmPlanDraftInput {
  machineId?: string | null;
  category?: string | null;
  title: string;
  intervalDays?: number | null;
  meterInterval?: number | null;
  meterTolerance?: number | null;
  lastMeterReading?: number | null;
  /** The plant's day, `YYYY-MM-DD`; a calendar date, never an instant. */
  lastDoneOn?: string | null;
  checklist?: readonly unknown[];
  active?: boolean;
  /** The plan's clock anchor, at the plant's local midnight; an imported plan may start in the future. */
  createdAt?: Date;
}

export interface PmPlan {
  id: string;
  machineId: string | null;
  category: string | null;
  title: string;
  intervalDays: number | null;
  meterInterval: number | null;
  meterTolerance: number | null;
  lastMeterReading: number | null;
  lastDoneOn: string | null;
  checklist: unknown[];
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  /** The PM type this row is a machine's copy of (ADR 0278); null for the full PM, the first type. */
  type: PmPlanType | null;
  /** How long this PM takes, in minutes: the machine's own figure, else its type's; null when nobody has said. */
  standardMinutes: number | null;
  /** The first date somebody gave this machine's full PM; set, the nightly run keeps its next date coming. */
  startsOn: string | null;
}

/** What a plan takes from its PM type besides its frequency, time and checklist (ADR 0278). */
export interface PmPlanType {
  id: string;
  name: string;
  doneBy: PmDoneBy;
  /** Production agrees the day first, as for the full PM (ADR 0095). */
  askProduction: boolean;
  /** A bigger PM done on the machine counts as this one too. */
  coveredByBigger: boolean;
}

export interface AssetRegisterInput {
  kind: AssetKind;
  machineId?: string | null;
  vendor?: string | null;
  reference?: string | null;
  startsOn?: string | null;
  endsOn?: string | null;
  dueOn?: string | null;
  leadDays?: number;
  ownerPersonId?: string | null;
  notes?: string | null;
  serviceTypeId?: string | null;
  months?: number | null;
  contractId?: string | null;
  notRenewing?: boolean;
}

export interface AssetRegisterRow {
  id: string;
  kind: AssetKind;
  machineId: string | null;
  vendor: string | null;
  reference: string | null;
  startsOn: string | null;
  endsOn: string | null;
  dueOn: string | null;
  leadDays: number;
  ownerPersonId: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * A plan's columns as its machine runs it (ADR 0278): a row of a PM type takes the type's name, and its frequency, time
 * and checklist wherever the machine has none of its own. The full PM's rows have no type and read as stored.
 */
export const PM_PLAN_COLUMNS = `p.id, p.machine_id, p.category, COALESCE(t.name, p.title) AS title,
  COALESCE(p.interval_days, t.interval_days) AS interval_days,
  p.meter_interval::float8 AS meter_interval, p.meter_tolerance::float8 AS meter_tolerance,
  p.last_meter_reading::float8 AS last_meter_reading, p.last_done_on::text AS last_done_on,
  CASE WHEN t.id IS NOT NULL AND p.checklist = '[]'::jsonb THEN t.checklist ELSE p.checklist END AS checklist,
  p.active AND COALESCE(t.active, true) AS active, p.created_at, p.updated_at,
  COALESCE(p.standard_minutes, t.standard_minutes) AS standard_minutes,
  t.id AS type_id, t.name AS type_name, t.done_by AS type_done_by, t.ask_production AS type_ask_production,
  t.covered_by_bigger AS type_covered_by_bigger, p.starts_on::text AS starts_on`;
export const PM_PLAN_FROM =
  'pm_plan p LEFT JOIN pm_type t ON t.tenant_id = p.tenant_id AND t.id = p.pm_type_id';

export const ASSET_COLUMNS = `id, kind, machine_id, vendor, reference, starts_on::text AS starts_on,
  ends_on::text AS ends_on, due_on::text AS due_on, lead_days, owner_person_id, notes,
  created_at, updated_at`;
/** The register columns plus the line's type, tenure, contract and renewal flag (ADR 0343, migration 0153). */
export const SERVICE_COLUMNS = `${ASSET_COLUMNS}, service_type_id, months, contract_id, not_renewing`;

export function pmPlanRow(row: Record<string, unknown>): PmPlan {
  return {
    id: row.id as string,
    machineId: (row.machine_id as string | null) ?? null,
    category: (row.category as string | null) ?? null,
    title: row.title as string,
    intervalDays: (row.interval_days as number | null) ?? null,
    meterInterval: (row.meter_interval as number | null) ?? null,
    meterTolerance: (row.meter_tolerance as number | null) ?? null,
    lastMeterReading: (row.last_meter_reading as number | null) ?? null,
    lastDoneOn: (row.last_done_on as string | null) ?? null,
    checklist: (row.checklist as unknown[] | null) ?? [],
    active: row.active === true,
    createdAt: new Date(row.created_at as string | number | Date),
    updatedAt: new Date(row.updated_at as string | number | Date),
    type: row.type_id
      ? {
          id: row.type_id as string,
          name: row.type_name as string,
          doneBy: row.type_done_by as PmDoneBy,
          askProduction: row.type_ask_production === true,
          coveredByBigger: row.type_covered_by_bigger === true,
        }
      : null,
    standardMinutes: (row.standard_minutes as number | null) ?? null,
    startsOn: (row.starts_on as string | null) ?? null,
  };
}

function assetRow(row: Record<string, unknown>): AssetRegisterRow {
  return {
    id: row.id as string,
    kind: row.kind as AssetKind,
    machineId: (row.machine_id as string | null) ?? null,
    vendor: (row.vendor as string | null) ?? null,
    reference: (row.reference as string | null) ?? null,
    startsOn: (row.starts_on as string | null) ?? null,
    endsOn: (row.ends_on as string | null) ?? null,
    dueOn: (row.due_on as string | null) ?? null,
    leadDays: row.lead_days as number,
    ownerPersonId: (row.owner_person_id as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    createdAt: new Date(row.created_at as string | number | Date),
    updatedAt: new Date(row.updated_at as string | number | Date),
  };
}

/** One PM plan draft (D17: the checklist is a list on the row; the job it produces is a ticket with channel `pm`). */
export async function insertPmPlan(
  tx: Db,
  tenantId: string,
  draft: PmPlanDraftInput,
): Promise<PmPlan> {
  const row = (
    await tx.query(
      `INSERT INTO pm_plan (tenant_id, machine_id, category, title, interval_days, meter_interval,
         meter_tolerance, last_meter_reading, last_done_on, checklist, active, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12, now()))
       RETURNING id, machine_id, category, title, interval_days, meter_interval::float8 AS meter_interval,
         meter_tolerance::float8 AS meter_tolerance, last_meter_reading::float8 AS last_meter_reading,
         last_done_on::text AS last_done_on, checklist, active, created_at, updated_at`,
      [
        tenantId,
        draft.machineId ?? null,
        draft.category ?? null,
        draft.title,
        draft.intervalDays ?? null,
        draft.meterInterval ?? null,
        draft.meterTolerance ?? null,
        draft.lastMeterReading ?? null,
        draft.lastDoneOn ?? null,
        JSON.stringify(draft.checklist ?? []),
        draft.active ?? true,
        draft.createdAt ?? null,
      ],
    )
  ).rows[0];
  return pmPlanRow(row as Record<string, unknown>);
}

export async function pmPlanById(
  tx: Db,
  tenantId: string,
  id: string,
  lock?: 'update',
): Promise<PmPlan | null> {
  const row = (
    await tx.query(
      `SELECT ${PM_PLAN_COLUMNS} FROM ${PM_PLAN_FROM} WHERE p.tenant_id = $1 AND p.id = $2${
        lock === 'update' ? ' FOR UPDATE OF p' : ''
      }`,
      [tenantId, id],
    )
  ).rows[0];
  return row ? pmPlanRow(row as Record<string, unknown>) : null;
}

/** The plans with these ids, switched off or not, by id: what a planned PM date reads its title and interval from. */
export async function pmPlansByIds(
  tx: Db,
  tenantId: string,
  ids: readonly string[],
): Promise<Map<string, PmPlan>> {
  if (ids.length === 0) return new Map();
  const rows = (
    await tx.query(
      `SELECT ${PM_PLAN_COLUMNS} FROM ${PM_PLAN_FROM} WHERE p.tenant_id = $1 AND p.id = ANY($2::uuid[])`,
      [tenantId, ids],
    )
  ).rows;
  return new Map(rows.map((row) => [row.id as string, pmPlanRow(row as Record<string, unknown>)]));
}

/** The machine's one active machine plan of the full PM (R3): the settings screen refuses a second one with a 409. */
export async function activePlanForMachine(
  tx: Db,
  tenantId: string,
  machineId: string,
  exceptId?: string,
): Promise<PmPlan | null> {
  const row = (
    await tx.query(
      `SELECT ${PM_PLAN_COLUMNS} FROM ${PM_PLAN_FROM}
        WHERE p.tenant_id = $1 AND p.machine_id = $2 AND p.active AND p.pm_type_id IS NULL
          AND ($3::uuid IS NULL OR p.id <> $3)
        ORDER BY p.updated_at DESC LIMIT 1`,
      [tenantId, machineId, exceptId ?? null],
    )
  ).rows[0];
  return row ? pmPlanRow(row as Record<string, unknown>) : null;
}

/** A plan as the scheduler sees it: the old `machineId` is the target machine, even for a category plan. */
export interface PmScheduledPlan extends Omit<PmPlan, 'machineId'> {
  /** The machine the effective plan is for: its own machine plan, else the category plan covering it (R3). */
  machineId: string;
  /** Whether it is the machine's own plan, not its category's. */
  ownPlan: boolean;
}

function scheduledPlanRow(row: Record<string, unknown>): PmScheduledPlan {
  return {
    ...pmPlanRow(row),
    machineId: row.target_machine_id as string,
    ownPlan: row.machine_id !== null,
  };
}

/**
 * One effective plan of the full PM per machine (R3): an active machine plan, else the most recently updated active category plan
 * for the machine's category, with scrapped machines left out. The other PM types are `typedPmPlans`' (ADR 0278). `pm.generate` reads this; the settings screen uses
 * `activePlanForMachine` to refuse a duplicate and the ticket detail uses `pmPlanForMachine`.
 */
export async function pmPlansForScheduling(tx: Db, tenantId: string): Promise<PmScheduledPlan[]> {
  const rows = (
    await tx.query(
      `SELECT DISTINCT ON (m.id) m.id AS target_machine_id, ${PM_PLAN_COLUMNS}
         FROM machine m
         JOIN (${PM_PLAN_FROM}) ON p.tenant_id = m.tenant_id AND p.active AND p.pm_type_id IS NULL
           AND (p.machine_id = m.id OR (p.machine_id IS NULL AND p.category = m.category))
        WHERE m.tenant_id = $1 AND m.status <> 'scrapped'
        ORDER BY m.id, (p.machine_id IS NOT NULL) DESC, p.updated_at DESC`,
      [tenantId],
    )
  ).rows;
  return rows.map((row) => scheduledPlanRow(row as Record<string, unknown>));
}

/**
 * The machine's effective plan of the full PM (R3): its active machine plan, else the active category plan for its category. The
 * one resolver `pm.generate`, the ticket detail and the close share; a switched-off plan resolves to null.
 */
export async function pmPlanForMachine(
  tx: Db,
  tenantId: string,
  machineId: string,
  lock?: 'update',
): Promise<PmPlan | null> {
  const row = (
    await tx.query(
      `SELECT ${PM_PLAN_COLUMNS} FROM ${PM_PLAN_FROM}
        WHERE p.tenant_id = $1 AND p.active AND p.pm_type_id IS NULL
          AND (p.machine_id = $2
            OR (p.machine_id IS NULL
              AND p.category = (SELECT category FROM machine WHERE tenant_id = $1 AND id = $2)))
        ORDER BY (p.machine_id IS NOT NULL) DESC, p.updated_at DESC
        LIMIT 1${lock === 'update' ? ' FOR UPDATE OF p' : ''}`,
      [tenantId, machineId],
    )
  ).rows[0];
  return row ? pmPlanRow(row as Record<string, unknown>) : null;
}

/**
 * Moves the plan's clock after a PM job closes (49c, R8): `last_done_on` is the later done day and
 * `last_meter_reading` the later reading, so a late close never walks the plan backwards. Inside the ticket's own
 * transaction; an **active** plan only — a plan switched off after the job opened keeps its dates (R8). The close
 * event is the authority for who and when; the plan carries no history of its own (D17).
 */
export async function recordPmCompletion(
  tx: Db,
  tenantId: string,
  input: { planId: string; doneOn: string; meter: number | null },
): Promise<void> {
  await tx.query(
    `UPDATE pm_plan
        SET last_done_on = GREATEST(last_done_on, $3::date),
            last_meter_reading = CASE WHEN $4::float8 IS NULL THEN last_meter_reading
                                      ELSE GREATEST(COALESCE(last_meter_reading, $4::float8), $4::float8) END,
            updated_at = now()
      WHERE tenant_id = $1 AND id = $2 AND active`,
    [tenantId, input.planId, input.doneOn, input.meter],
  );
}

/** The columns after the kind, in the INSERT's order, empty ones as null. */
const assetValues = (asset: AssetRegisterInput): unknown[] => [
  ...[
    asset.machineId,
    asset.vendor,
    asset.reference,
    asset.startsOn,
    asset.endsOn,
    asset.dueOn,
  ].map((value) => value ?? null),
  asset.leadDays ?? 0,
  ...[asset.ownerPersonId, asset.notes, asset.serviceTypeId, asset.months, asset.contractId].map(
    (value) => value ?? null,
  ),
  asset.notRenewing ?? false,
];

/**
 * The one INSERT into `asset_register`, shared by the published `insertAssetRegister` and the settings store (51a).
 * Returns the raw row so a caller with its own reply shape (the generated screen) reads the same columns.
 */
export async function insertAssetRow(
  tx: Db,
  tenantId: string,
  asset: AssetRegisterInput,
): Promise<Record<string, unknown>> {
  return (
    await tx.query(
      `INSERT INTO asset_register (tenant_id, kind, machine_id, vendor, reference, starts_on,
         ends_on, due_on, lead_days, owner_person_id, notes, service_type_id, months, contract_id, not_renewing)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       RETURNING ${SERVICE_COLUMNS}`,
      [tenantId, asset.kind, ...assetValues(asset)],
    )
  ).rows[0] as Record<string, unknown>;
}

/** One AMC, warranty, legal or calibration row of the plant's register. */
export async function insertAssetRegister(
  tx: Db,
  tenantId: string,
  asset: AssetRegisterInput,
): Promise<AssetRegisterRow> {
  return assetRow(await insertAssetRow(tx, tenantId, asset));
}

export async function assetRegisterById(
  tx: Db,
  tenantId: string,
  id: string,
): Promise<AssetRegisterRow | null> {
  const row = (
    await tx.query(`SELECT ${ASSET_COLUMNS} FROM asset_register WHERE tenant_id = $1 AND id = $2`, [
      tenantId,
      id,
    ])
  ).rows[0];
  return row ? assetRow(row as Record<string, unknown>) : null;
}
