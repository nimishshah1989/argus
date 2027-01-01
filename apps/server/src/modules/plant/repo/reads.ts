import type { PoolClient } from 'pg';
import { LOCKOUT_FLAG_LISTS, type Criticality, type LockoutStep } from '@uptimo/shared';
import { tenantInfo } from '../../identity/index.js';
import type { FailureCodeSeed } from '../failure-code-defaults.js';

type Db = Pick<PoolClient, 'query'>;

export interface MachineRow {
  id: string;
  code: string;
  category: string | null;
  cell: string | null;
  criticality: Criticality | null;
  status: string;
}

export async function machinesByIds(
  tx: Db,
  tenantId: string,
  ids: readonly string[],
  lock?: 'share',
): Promise<MachineRow[]> {
  return (
    await tx.query(
      `SELECT id, code, category, cell, criticality, status FROM machine WHERE tenant_id = $1 AND id = ANY($2::uuid[]) ORDER BY id${lock === 'share' ? ' FOR SHARE' : ''}`,
      [tenantId, ids],
    )
  ).rows;
}

/**
 * The machines the live board leaves out, from the machine's group and segment as they are now: in a hidden group, or in
 * a segment kept off the board, or hidden one by one (Settings, S85). The one server-side definition; the board's counts and tiles use it.
 */
export async function offBoardMachineIds(tx: Db, tenantId: string): Promise<string[]> {
  const rows = (
    await tx.query(
      `SELECT m.id FROM machine m
       LEFT JOIN machine_group g ON g.id = m.group_id
       LEFT JOIN segment s ON s.id = m.segment_id
       WHERE m.tenant_id = $1
         AND (g.hidden OR s.show_on_board = false OR m.metadata->>'hiddenFromBoard' = 'true')`,
      [tenantId],
    )
  ).rows;
  return rows.map((row) => row.id as string);
}

/** Every shift, switched off or not: the SLA calendar and past results never depend on what the floor is offered. */
export async function shiftWindows(tx: Db): Promise<Record<string, unknown>[]> {
  return (
    await tx.query(
      'SELECT code, starts_at::text, ends_at::text, crosses_midnight FROM shift ORDER BY code',
    )
  ).rows;
}

export async function setting(tx: Db, tenantId: string, key: string): Promise<unknown> {
  return (
    await tx.query('SELECT value FROM setting WHERE tenant_id = $1 AND key = $2', [tenantId, key])
  ).rows[0]?.value;
}

export async function listItem(
  tx: Db,
  tenantId: string,
  list: string,
  code: string,
): Promise<{ is_vendor: boolean; pauses_sla: boolean } | undefined> {
  return (
    await tx.query(
      'SELECT is_vendor, pauses_sla FROM list_item WHERE tenant_id = $1 AND list = $2 AND code = $3',
      [tenantId, list, code],
    )
  ).rows[0];
}

export interface ShiftNow {
  id: string;
  code: string;
  /** The date this shift started on: after midnight inside a night shift it is the day before. */
  day: string;
}

/**
 * The shift in force at `at` in the tenant zone (switched-off shifts do not count; the later-starting shift owns an
 * overlap), with its own date taken from that same row.
 */
export async function shiftNowAt(
  tx: Db,
  timeZone: string | null,
  at: Date,
): Promise<ShiftNow | undefined> {
  return (
    await tx.query(
      `WITH local AS (SELECT ($2::timestamptz AT TIME ZONE $1) AS ts)
       SELECT id, code,
              (CASE WHEN crosses_midnight AND ts::time < ends_at THEN ts::date - 1 ELSE ts::date END)::text AS day
         FROM shift, local
        WHERE active AND ((NOT crosses_midnight AND ts::time >= starts_at AND ts::time < ends_at)
           OR (crosses_midnight AND (ts::time >= starts_at OR ts::time < ends_at)))
        ORDER BY starts_at DESC LIMIT 1`,
      [timeZone, at],
    )
  ).rows[0];
}

export async function shiftCodeAt(
  tx: Db,
  timeZone: string | null,
  at: Date,
): Promise<string | undefined> {
  return (await shiftNowAt(tx, timeZone, at))?.code;
}

/**
 * The production date of a moment: the plant's calendar date, except that a stop after midnight inside a shift
 * that crosses midnight belongs to the day that shift started (DOMAIN §5). A moment no shift covers keeps its own date.
 */
export async function productionDateAt(tx: Db, timeZone: string | null, at: Date): Promise<string> {
  const row = (
    await tx.query(
      `WITH local AS (SELECT ($2::timestamptz AT TIME ZONE $1) AS ts)
       SELECT (CASE WHEN s.crosses_midnight AND local.ts::time < s.ends_at
                    THEN local.ts::date - 1 ELSE local.ts::date END)::text AS day
         FROM local
         LEFT JOIN LATERAL (
           SELECT crosses_midnight, ends_at FROM shift
            WHERE (NOT crosses_midnight AND local.ts::time >= starts_at AND local.ts::time < ends_at)
               OR (crosses_midnight AND (local.ts::time >= starts_at OR local.ts::time < ends_at))
            ORDER BY starts_at DESC LIMIT 1) s ON true`,
      [timeZone, at],
    )
  ).rows[0];
  return row.day as string;
}

export async function activeMachineByCode(
  tx: Db,
  tenantId: string,
  code: string,
): Promise<MachineRow[]> {
  return (
    await tx.query(
      'SELECT id, code, category, cell, criticality FROM machine WHERE tenant_id = $1 AND code = $2 AND status = $3',
      [tenantId, code, 'active'],
    )
  ).rows;
}

/** A machine by code whatever its status: a past breakdown or plant-event line may name one that is switched off. */
export async function machineByCode(
  tx: Db,
  tenantId: string,
  code: string,
): Promise<Omit<MachineRow, 'status'>[]> {
  return (
    await tx.query(
      'SELECT id, code, category, cell, criticality FROM machine WHERE tenant_id = $1 AND code = $2',
      [tenantId, code],
    )
  ).rows;
}

/** Entries of these lists that are switched off: off for new tickets, still shown on old reports (ticket 47). */
export async function switchedOffListItems(
  tx: Db,
  tenantId: string,
  lists: readonly string[],
): Promise<Record<string, unknown>[]> {
  return (
    await tx.query(
      `SELECT list, code FROM list_item WHERE tenant_id = $1 AND NOT active AND list = ANY($2)`,
      [tenantId, lists],
    )
  ).rows;
}

export async function activeListItems(
  tx: Db,
  tenantId: string,
  lists: readonly string[],
): Promise<Record<string, unknown>[]> {
  return (
    await tx.query(
      `SELECT list, code, is_vendor, pauses_sla FROM list_item
     WHERE tenant_id = $1 AND active AND list = ANY($2)`,
      [tenantId, lists],
    )
  ).rows;
}

export async function shiftsOf(tx: Db, tenantId: string): Promise<Record<string, unknown>[]> {
  return (
    await tx.query(
      'SELECT code, starts_at, ends_at, crosses_midnight FROM shift WHERE tenant_id = $1',
      [tenantId],
    )
  ).rows;
}

/** How long each working shift of the plant is, in minutes; a shift switched off is left out. */
export async function shiftLengths(tx: Db, tenantId: string): Promise<number[]> {
  const rows = await tx.query(
    `SELECT (EXTRACT(EPOCH FROM (ends_at - starts_at)) / 60)::int
              + CASE WHEN ends_at <= starts_at THEN 1440 ELSE 0 END AS minutes
       FROM shift WHERE tenant_id = $1 AND active ORDER BY code`,
    [tenantId],
  );
  return rows.rows.map((row) => row.minutes as number);
}

export interface MachineFamily {
  machine: {
    id: string;
    code: string;
    make: string | null;
    model: string | null;
    category: string | null;
  };
  siblings: { id: string; code: string }[]; // same model and make, this machine excluded
}

export async function machineFamily(
  tx: Db,
  tenantId: string,
  machineId: string,
): Promise<MachineFamily | null> {
  const machine = (
    await tx.query(
      'SELECT id, code, make, model, category FROM machine WHERE tenant_id = $1 AND id = $2',
      [tenantId, machineId],
    )
  ).rows[0];
  if (!machine) return null;
  if (!machine.model?.trim()) return { machine, siblings: [] };
  const siblings = (
    await tx.query(
      `SELECT id, code FROM machine
        WHERE tenant_id = $1 AND id <> $2
          AND lower(btrim(model)) = lower(btrim($3))
          AND lower(btrim(COALESCE(make, ''))) = lower(btrim(COALESCE($4, '')))
        ORDER BY code LIMIT 50`,
      [tenantId, machineId, machine.model, machine.make],
    )
  ).rows;
  return { machine, siblings };
}

/**
 * The work types and breakdown categories flagged "needs lockout", by code and by label (the floor sends a work
 * type's label). A switched-off entry still counts: tickets raised with it are still open.
 */
export async function lockoutFlagged(
  tx: Db,
  tenantId: string,
): Promise<{ list: string; names: string[] }[]> {
  const { rows } = await tx.query(
    'SELECT list, code, label FROM list_item WHERE tenant_id = $1 AND needs_lockout AND list = ANY($2)',
    [tenantId, LOCKOUT_FLAG_LISTS],
  );
  return LOCKOUT_FLAG_LISTS.map((list) => ({
    list,
    names: rows
      .filter((r) => r.list === list)
      .flatMap((r) => [r.code as string, r.label as string]),
  }));
}

/** The plant's active lockout steps in order. None when the head has switched every one off. */
export async function lockoutSteps(tx: Db, tenantId: string): Promise<LockoutStep[]> {
  const { rows } = await tx.query(
    `SELECT code, label, label_gu, label_hi FROM list_item
      WHERE tenant_id = $1 AND list = 'lockout_step' AND active ORDER BY sort, code`,
    [tenantId],
  );
  return rows.map((r) => ({
    code: r.code,
    label: r.label,
    labelGu: r.label_gu ?? null,
    labelHi: r.label_hi ?? null,
  }));
}

/** Two first reads of the lockout steps take turns. */
export async function lockLockoutSeed(tx: Db, tenantId: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`lockout-seed:${tenantId}`]);
}

/** Whether the plant has any lockout step at all (a switched-off one still counts: the head's own choice stands). */
export async function hasLockoutSteps(tx: Db, tenantId: string): Promise<boolean> {
  const found = await tx.query(
    "SELECT 1 FROM list_item WHERE tenant_id = $1 AND list = 'lockout_step' LIMIT 1",
    [tenantId],
  );
  return (found.rowCount ?? 0) > 0;
}

/** One starting step; one that is already there is left alone. */
export async function insertLockoutStep(
  tx: Db,
  tenantId: string,
  step: { code: string; label: string; sort: number },
): Promise<void> {
  await tx.query(
    `INSERT INTO list_item (tenant_id, list, code, label, sort) VALUES ($1, 'lockout_step', $2, $3, $4)
     ON CONFLICT (tenant_id, list, code) DO NOTHING`,
    [tenantId, step.code, step.label, step.sort],
  );
}

/** Today in the plant's own time zone, as a date the database and the screens both read. */
export async function plantToday(tx: Db, tenantId: string, at: Date = new Date()): Promise<string> {
  const { time_zone: timeZone } = await tenantInfo(tx, tenantId);
  return at.toLocaleDateString('en-CA', { timeZone });
}

/** The plant's own day and time of day ("HH:MM"), for a deadline given as a clock time. */
export async function plantClock(
  tx: Db,
  tenantId: string,
  at: Date = new Date(),
): Promise<{ day: string; time: string }> {
  const { time_zone: timeZone } = await tenantInfo(tx, tenantId);
  const time = at.toLocaleTimeString('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return { day: at.toLocaleDateString('en-CA', { timeZone }), time };
}

/** A `failure_code` entry: the plant's canonical code and the old codes folded onto it. */
export interface FailureCodeEntry {
  code: string;
  aliases: string[];
}

/** The plant's failure codes, switched off ones included (a close already recorded keeps its code). */
export async function failureCodes(tx: Db, tenantId: string): Promise<FailureCodeEntry[]> {
  return (
    await tx.query(
      `SELECT code, aliases FROM list_item
        WHERE tenant_id = $1 AND list = 'failure_code' ORDER BY sort, code`,
      [tenantId],
    )
  ).rows;
}

/** One of the plant's own maintenance codes, as it seeds the failure list. */
export interface MaintenanceCodeRow {
  code: string;
  label: string;
  sort: number;
  active: boolean;
}

/** The plant's maintenance codes, switched off ones included: the list 47's failure list is copied from. */
export async function maintenanceCodes(tx: Db, tenantId: string): Promise<MaintenanceCodeRow[]> {
  return (
    await tx.query(
      `SELECT code, label, sort, active FROM list_item
        WHERE tenant_id = $1 AND list = 'maint_code' ORDER BY sort, code`,
      [tenantId],
    )
  ).rows;
}

/** Whether the plant has any failure code at all (a switched-off one still counts: the list is seeded once). */
export async function hasFailureCodes(tx: Db, tenantId: string): Promise<boolean> {
  const found = await tx.query(
    "SELECT 1 FROM list_item WHERE tenant_id = $1 AND list = 'failure_code' LIMIT 1",
    [tenantId],
  );
  return (found.rowCount ?? 0) > 0;
}

/** One starting code; one that is already there (another writer won) is left alone. */
export async function insertFailureCode(
  tx: Db,
  tenantId: string,
  row: FailureCodeSeed,
): Promise<void> {
  await tx.query(
    `INSERT INTO list_item (tenant_id, list, code, label, sort, active, aliases)
     VALUES ($1, 'failure_code', $2, $3, $4, $5, $6)
     ON CONFLICT (tenant_id, list, code) DO NOTHING`,
    [tenantId, row.code, row.label, row.sort, row.active, row.aliases],
  );
}

/** Two first reads of the list take turns; the caller re-checks the list after taking it. */
export async function lockFailureCodeSeed(tx: Db, tenantId: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`failure-code-seed:${tenantId}`]);
}
