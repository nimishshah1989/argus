import type { PoolClient } from 'pg';
import { LIST_NAMES } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;
type Row = Record<string, unknown>;

/**
 * Every machine of the plant, switched off or scrapped ones too (history names them), with its segment's code; with
 * `ids`, only those (a drill-down's rows).
 */
export async function machinesForEngine(tx: Db, ids?: readonly string[]): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT m.id, m.code, s.code AS segment, m.category, m.cell, m.location, m.make, m.model, m.controller,
              m.serial, m.controller_model, m.controller_serial,
              m.year, m.purchased_on::text AS purchased_on, m.power_kw::float8 AS power_kw,
              m.capacity_kva::float8 AS capacity_kva, m.asset_code, m.status, m.criticality, m.metadata
         FROM machine m LEFT JOIN segment s ON s.id = m.segment_id
        ${ids ? 'WHERE m.id = ANY($1::uuid[])' : ''}
        ORDER BY m.code, m.id`,
      ids ? [ids] : [],
    )
  ).rows;
}

/** Every machine move of the plant, or with `ids` only those (a drill-down's rows). */
export async function movesForEngine(tx: Db, ids?: readonly string[]): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT id, machine_id, from_cell, to_cell, from_location, to_location, effective_from::text AS effective_from
         FROM machine_move ${ids ? 'WHERE id = ANY($1::uuid[])' : ''} ORDER BY effective_from, id`,
      ids ? [ids] : [],
    )
  ).rows;
}

/**
 * Every shift of the plant, switched off ones too: the standard KPI family's working-hours basis is the union of
 * the *active* windows, and a switched-off row must still arrive so the figure can say it is off (ticket 48).
 */
export async function shiftsForEngine(tx: Db, tenantId: string): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT code, name, starts_at::text AS starts_at, ends_at::text AS ends_at, crosses_midnight, active
         FROM shift WHERE tenant_id = $1 ORDER BY code`,
      [tenantId],
    )
  ).rows;
}

/** The plant's lists, off entries included, so a report that names a code since switched off still resolves. */
export async function listsForEngine(tx: Db): Promise<Row[]> {
  return (
    await tx.query(
      'SELECT list, code, label, active FROM list_item WHERE list = ANY($1) ORDER BY list, sort, code',
      [LIST_NAMES],
    )
  ).rows;
}

/**
 * The one row holding a plant's value for a setting key, made from `defaults` when the plant never set it.
 * A second call changes nothing.
 */
export async function ensureSettingRow(
  tx: Db,
  tenantId: string,
  key: string,
  defaults: Record<string, unknown>,
): Promise<void> {
  await tx.query(
    'INSERT INTO setting (tenant_id, key, value) VALUES ($1, $2, $3) ON CONFLICT (tenant_id, key) DO NOTHING',
    [tenantId, key, JSON.stringify(defaults)],
  );
}

/**
 * Every PM plan of the plant, switched-off ones too (ticket 50b): the engine resolves each machine's effective plan
 * itself (`effectivePmPlan`), so a category plan has to arrive as well as a machine's own. The plan's plant-local
 * `created_at` day is its clock anchor, which is why the instant is read and not a date.
 */
export async function pmPlansForEngine(tx: Db): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT id, machine_id, category, interval_days, created_at, last_done_on::text AS last_done_on,
              active, updated_at
         FROM pm_plan WHERE pm_type_id IS NULL ORDER BY created_at, id`,
    )
  ).rows;
}

/** The wait reasons with their vendor flag (insight 2): the engine's list read carries no flags. */
export async function waitReasonsForInsights(tx: Db): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT code, label, is_vendor FROM list_item WHERE list = 'wait_reason' ORDER BY sort, code`,
    )
  ).rows;
}

/** Every PM plan with its title and checklist (insights 5 and 9 read the interval and the reading items); a category plan carries its category. */
export async function pmPlansForInsights(tx: Db): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT id, machine_id, category, title, interval_days, checklist, active FROM pm_plan
        WHERE pm_type_id IS NULL ORDER BY created_at, id`,
    )
  ).rows;
}
