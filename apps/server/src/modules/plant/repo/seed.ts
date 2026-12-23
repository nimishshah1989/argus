import type { PoolClient } from 'pg';
import { insertAssetRegister, insertPmPlan, type AssetKind } from './records.js';

type Db = Pick<PoolClient, 'query'>;

export interface NewMachine {
  code: string;
  segment: string;
  category: string | null;
  make: string | null;
  model: string | null;
  serial: string | null;
  controller: string | null;
  controllerModel: string | null;
  controllerSerial: string | null;
  year: number | null;
  purchasedOn: string | null;
  powerKw: number | null;
  location: string | null;
  cell: string | null;
  assetCode: string | null;
  capacityKva: number | null;
}

export interface NewListItem {
  list: string;
  code: string;
  label: string;
  active: boolean;
  isVendor?: boolean;
  pausesSla?: boolean;
  /** A machine category's register code (ADR 0227); other lists leave it empty. */
  tag?: string;
}

export interface NewShift {
  code: string;
  name: string;
  startsAt: string;
  endsAt: string;
  crossesMidnight: boolean;
}

export interface NewGlossaryTerm {
  source: string;
  english: string;
  direction: string;
}

export async function insertSegments(
  tx: Db,
  tenantId: string,
  codes: string[],
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const [index, code] of codes.entries()) {
    const row = (
      await tx.query(
        'INSERT INTO segment (tenant_id, code, name, sort, group_by) VALUES ($1, $2, $2, $3, $4) RETURNING id',
        [tenantId, code, index, code === 'CNC' ? 'letters' : 'category'],
      )
    ).rows[0] as { id: string };
    ids.set(code, row.id);
  }
  return ids;
}

export async function insertMachines(
  tx: Db,
  tenantId: string,
  segmentIds: Map<string, string>,
  machines: NewMachine[],
): Promise<void> {
  for (const m of machines) {
    await tx.query(
      `INSERT INTO machine (tenant_id, code, segment_id, category, make, model, serial, controller, controller_model, controller_serial, year, purchased_on, power_kw, location, cell, asset_code, capacity_kva)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        tenantId,
        m.code,
        segmentIds.get(m.segment),
        m.category,
        m.make,
        m.model,
        m.serial,
        m.controller,
        m.controllerModel,
        m.controllerSerial,
        m.year,
        m.purchasedOn,
        m.powerKw,
        m.location,
        m.cell,
        m.assetCode,
        m.capacityKva,
      ],
    );
  }
}

export async function insertListItems(
  tx: Db,
  tenantId: string,
  lists: NewListItem[],
): Promise<void> {
  for (const item of lists) {
    await tx.query(
      'INSERT INTO list_item (tenant_id, list, code, label, sort, active, is_vendor, pauses_sla, tag) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
      [
        tenantId,
        item.list,
        item.code,
        item.label,
        0,
        item.active,
        item.isVendor ?? false,
        item.pausesSla ?? false,
        item.tag ?? null,
      ],
    );
  }
}

export async function insertShifts(tx: Db, tenantId: string, shifts: NewShift[]): Promise<void> {
  for (const shift of shifts) {
    await tx.query(
      'INSERT INTO shift (tenant_id, code, name, starts_at, ends_at, crosses_midnight) VALUES ($1, $2, $3, $4, $5, $6)',
      [tenantId, shift.code, shift.name, shift.startsAt, shift.endsAt, shift.crossesMidnight],
    );
  }
}

export async function insertSettings(
  tx: Db,
  tenantId: string,
  settings: Array<[string, unknown]>,
): Promise<void> {
  for (const [key, value] of settings) {
    await tx.query('INSERT INTO setting (tenant_id, key, value) VALUES ($1, $2, $3)', [
      tenantId,
      key,
      JSON.stringify(value),
    ]);
  }
}

export async function insertGlossaryTerms(
  tx: Db,
  tenantId: string,
  terms: NewGlossaryTerm[],
): Promise<void> {
  for (const term of terms) {
    await tx.query(
      'INSERT INTO glossary_term (tenant_id, source, english, direction) VALUES ($1, $2, $3, $4)',
      [tenantId, term.source, term.english, term.direction],
    );
  }
}

export interface NewPmPlan {
  /** The machine's register code; the seed resolves it to the machine's id. */
  machineId: string;
  title: string;
  intervalDays: number;
  lastDoneOn: string | null;
  /** The plan's clock anchor, a plant-local calendar day. */
  anchorOn: string;
  checklist: readonly unknown[];
}

/** The instant of a plant-local midnight: an imported plan's clock anchor, which may be in the future (R2). */
export function localMidnight(day: string, timeZone: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  const utc = Date.UTC(year!, month! - 1, date!);
  const offset = (at: number): number => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(at));
    const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const hour = value('hour') % 24;
    return (
      Date.UTC(
        value('year'),
        value('month') - 1,
        value('day'),
        hour,
        value('minute'),
        value('second'),
      ) - at
    );
  };
  let at = utc;
  // Two passes settle a zone whose offset differs on the far side of a daylight-saving change.
  for (let pass = 0; pass < 2; pass += 1) at = utc - offset(at);
  return new Date(at);
}

/**
 * The workbook's 125 machine plans. A pre-0015 schema has no `pm_plan` table: the three migration tests seed
 * an older schema and must still pass, so the insert is a no-op there (49a).
 */
export async function insertPmPlans(
  tx: Db,
  tenantId: string,
  plans: readonly NewPmPlan[],
  timeZone: string,
): Promise<void> {
  const exists = (await tx.query("SELECT to_regclass('public.pm_plan') AS table")).rows[0]?.table;
  if (!exists) return;
  // By tenant, not row security alone: the owner login that seeds may bypass it, and a demo server's trials share codes.
  const machines = (await tx.query('SELECT id, code FROM machine WHERE tenant_id = $1', [tenantId]))
    .rows as Array<{
    id: string;
    code: string;
  }>;
  const byCode = new Map(machines.map((machine) => [machine.code, machine.id]));
  for (const plan of plans) {
    const machineId = byCode.get(plan.machineId);
    if (!machineId) throw new Error(`seed: PM plan names unknown machine ${plan.machineId}`);
    await insertPmPlan(tx, tenantId, {
      machineId,
      title: plan.title,
      intervalDays: plan.intervalDays,
      lastDoneOn: plan.lastDoneOn,
      checklist: plan.checklist,
      createdAt: localMidnight(plan.anchorOn, timeZone),
    });
  }
}

export interface NewAssetRegister {
  /** The machine's register code; the seed resolves it to the machine's id. */
  machineCode: string;
  kind: AssetKind;
  vendor: string | null;
  reference: string | null;
  startsOn: string | null;
  endsOn: string | null;
  dueOn: string | null;
  leadDays: number;
  notes: string | null;
}

/**
 * The workbook's three register lines, written through the 46b seam after the machines exist in the same
 * transaction. A pre-0015 schema has no `asset_register` table (the migration tests seed an older schema), so the
 * insert is a no-op there (49a's guard). An unknown machine code skips its row with a conflict, never a failed seed.
 */
export async function insertAssetRegisters(
  tx: Db,
  tenantId: string,
  items: readonly NewAssetRegister[],
): Promise<string[]> {
  const exists = (await tx.query("SELECT to_regclass('public.asset_register') AS table")).rows[0]
    ?.table;
  if (!exists) return [];
  // By tenant, not row security alone: the owner login that seeds may bypass it, and a demo server's trials share codes.
  const machines = (await tx.query('SELECT id, code FROM machine WHERE tenant_id = $1', [tenantId]))
    .rows as Array<{
    id: string;
    code: string;
  }>;
  const byCode = new Map(machines.map((machine) => [machine.code, machine.id]));
  const conflicts: string[] = [];
  for (const item of items) {
    const machineId = byCode.get(item.machineCode);
    if (!machineId) {
      conflicts.push(`register line for ${item.machineCode} has no machine`);
      continue;
    }
    await insertAssetRegister(tx, tenantId, {
      kind: item.kind,
      machineId,
      vendor: item.vendor,
      reference: item.reference,
      startsOn: item.startsOn,
      endsOn: item.endsOn,
      dueOn: item.dueOn,
      leadDays: item.leadDays,
      notes: item.notes,
    });
  }
  return conflicts;
}

export interface PmPlanTopUp {
  added: number;
  /** Machines that already had a plan: left as they are. */
  kept: number;
  /** Plan machine codes that are not on the register: skipped, never a failed load. */
  unknown: string[];
}

/**
 * The workbook's plans for the machines that have none yet (staging, 13 Dec): a machine already covered by a plan,
 * its own or its category's,
 * from an earlier load or typed in Settings, keeps it untouched, so a second run adds nothing. Runs in the caller's
 * tenant transaction.
 */
export async function insertMissingPmPlans(
  tx: Db,
  tenantId: string,
  plans: readonly NewPmPlan[],
  timeZone: string,
): Promise<PmPlanTopUp> {
  // Held until the caller's transaction ends: a plan typed in Settings meanwhile waits, so no machine gets two.
  await tx.query('LOCK TABLE pm_plan IN SHARE ROW EXCLUSIVE MODE');
  const machines = (await tx.query('SELECT id, code FROM machine WHERE tenant_id = $1', [tenantId]))
    .rows as Array<{ id: string; code: string }>;
  const byCode = new Map(machines.map((machine) => [machine.code, machine.id]));
  // A machine is planned by its own plan or by any plan for its category (the scheduler's fallback, R3).
  const planned = new Set(
    (
      (
        await tx.query(
          `SELECT DISTINCT m.id FROM machine m
             JOIN pm_plan p ON p.tenant_id = m.tenant_id AND p.pm_type_id IS NULL
               AND (p.machine_id = m.id OR (p.machine_id IS NULL AND p.category = m.category))
            WHERE m.tenant_id = $1`,
          [tenantId],
        )
      ).rows as Array<{ id: string }>
    ).map((row) => row.id),
  );
  const result: PmPlanTopUp = { added: 0, kept: 0, unknown: [] };
  for (const plan of plans) {
    const machineId = byCode.get(plan.machineId);
    if (!machineId) {
      result.unknown.push(plan.machineId);
      continue;
    }
    if (planned.has(machineId)) {
      result.kept += 1;
      continue;
    }
    await insertPmPlan(tx, tenantId, {
      machineId,
      title: plan.title,
      intervalDays: plan.intervalDays,
      lastDoneOn: plan.lastDoneOn,
      checklist: plan.checklist,
      createdAt: localMidnight(plan.anchorOn, timeZone),
    });
    planned.add(machineId);
    result.added += 1;
  }
  return result;
}
