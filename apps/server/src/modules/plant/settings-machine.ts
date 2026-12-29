import type { Edit, Problem, Proposed, Resource } from './settings-resources.js';
import type { PoolClient } from 'pg';
import {
  DEFAULT_MACHINE_CRITICALITY,
  machineCreateSchema,
  machinePatchSchema,
  MACHINE_METADATA_KEYS,
} from '@uptimo/shared';
import { machineSwitchOffBlocker } from '../../kernel/index.js';
import {
  exists,
  groupSegment,
  insertMove,
  isLeftOut,
  isOffBoard,
  latestMoveDate,
  segmentIsOn,
  type Row,
} from './repo/plant-settings.js';
import { syncPmTypePlans } from './repo/pm-types.js';
import { plantToday } from './repo/reads.js';

type Db = Pick<PoolClient, 'query'>;
type Reply = Record<string, unknown>;

export const clock = (value: unknown) => String(value).slice(0, 5);

/**
 * The one place a machine is shaped for a caller. A stored null is a machine made before the lock's
 * "criticality starts at B" rule, so it reads as B here (the legacy default) and every screen and
 * severity answer sees a machine that has a criticality.
 */
/** A `date` column as `YYYY-MM-DD` (pg hands a Date or the text, by type parser). */
function dayText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  return String(value).slice(0, 10);
}

/** A `numeric` column as a number (pg hands it as text). */
function amountOf(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * A new machine's `metadata`: the old form's length, width, conveyor and efficiency (Bhaven's review row 36). Only
 * on create (a row with no id yet): an edit never rewrites `metadata`, which also holds the production switch.
 */
function machineMetadata(values: Reply): Record<string, unknown> {
  if ('id' in values) return {};
  const metadata: Record<string, unknown> = {};
  for (const [key, stored] of Object.entries(MACHINE_METADATA_KEYS)) {
    const value = values[key];
    if (value !== null && value !== undefined && value !== '') metadata[stored] = value;
  }
  return Object.keys(metadata).length > 0 ? { metadata } : {};
}

function machineReply(row: Row): Reply {
  return {
    id: row.id,
    code: row.code,
    category: row.category,
    cell: row.cell,
    area: row.area,
    location: row.location,
    segmentId: row.segment_id,
    groupId: row.group_id,
    criticality: row.criticality ?? DEFAULT_MACHINE_CRITICALITY,
    make: row.make,
    model: row.model,
    serial: row.serial,
    year: row.year,
    status: row.status,
    excludedFromProduction: isLeftOut(row),
    ...(isOffBoard(row) ? { hiddenFromBoard: true } : {}),
    controller: row.controller,
    controllerModel: row.controller_model,
    controllerSerial: row.controller_serial,
    purchasedOn: dayText(row.purchased_on),
    powerKw: amountOf(row.power_kw),
    capacityKva: amountOf(row.capacity_kva),
    assetCode: row.asset_code,
    active: row.status !== 'scrapped',
  };
}

/** Only references the edit touches are checked, so an old machine with odd links can still be switched off. */
async function checkLinks(tx: Db, m: Reply, patch?: Reply): Promise<Problem | null> {
  if (patch && !('segmentId' in patch) && !('groupId' in patch)) return null;
  const segmentId = m.segmentId as string | null | undefined;
  const groupId = m.groupId as string | null | undefined;
  if (segmentId && !(await exists(tx, 'segment', segmentId))) {
    return { field: 'segmentId', message: 'Unknown segment' };
  }
  if (!groupId) return null;
  const groupIn = await groupSegment(tx, groupId);
  if (!groupIn) return { field: 'groupId', message: 'Unknown group' };
  if (groupIn !== segmentId) {
    return { field: 'groupId', message: 'That group belongs to another segment' };
  }
  return null;
}

/** A cell change is dated today or earlier, and never before the machine's last move (the history stays in order). */
async function checkMoveDate(tx: Db, edit: Proposed): Promise<Problem | null> {
  const { before, patch } = edit;
  if (!('cell' in patch) || patch.cell === before.cell) return null;
  const today = await plantToday(tx, edit.tenantId);
  const day = (patch.effectiveFrom as string | undefined) ?? today;
  if (day > today)
    return { field: 'effectiveFrom', message: 'A cell change cannot be dated in the future' };
  const last = await latestMoveDate(tx, before.id as string);
  if (last && day < last) {
    return {
      field: 'effectiveFrom',
      message: `The machine's last move was on ${last}; date this one on or after it`,
    };
  }
  return null;
}

export const SEGMENT_OFF: Problem = { field: 'segmentId', message: 'That segment is switched off' };

/** A machine is put in service in a segment (made, moved there, or switched back on) only while it is switched on. */
async function checkSegmentOn(tx: Db, m: Reply, edit?: Proposed): Promise<Problem | null> {
  const segmentId = m.segmentId as string | null | undefined;
  if (!segmentId || m.status === 'scrapped') return null;
  const switchedOn = edit?.patch.status !== undefined && edit.before.status === 'scrapped';
  const entering = !edit || 'segmentId' in edit.patch || switchedOn;
  return entering && !(await segmentIsOn(tx, segmentId)) ? SEGMENT_OFF : null;
}

async function checkMachine(tx: PoolClient, m: Reply, edit?: Proposed): Promise<Problem | null> {
  const links = (await checkLinks(tx, m, edit?.patch)) ?? (await checkSegmentOn(tx, m, edit));
  if (links || !edit) return links;
  if (edit.patch.status === 'scrapped' && edit.before.status !== 'scrapped') {
    const blocker = await machineSwitchOffBlocker(tx, edit.tenantId, edit.before.id as string);
    if (blocker) return { field: 'active', message: blocker, conflict: true };
  }
  return checkMoveDate(tx, edit);
}

/** A machine's first day in a new cell is today in the plant's own time zone unless the screen says so. */
async function recordMove(tx: Db, edit: Edit): Promise<void> {
  if (edit.before.cell === edit.after.cell) return;
  await insertMove(tx, {
    tenantId: edit.tenantId,
    machineId: edit.after.id as string,
    fromCell: edit.before.cell as string | null,
    toCell: edit.after.cell as string | null,
    effectiveFrom:
      (edit.patch.effectiveFrom as string | undefined) ?? (await plantToday(tx, edit.tenantId)),
  });
}

function machineAction(before: Reply, after: Reply): string {
  if (before.status !== 'scrapped' && after.status === 'scrapped') return 'machine.switch_off';
  if (before.status === 'scrapped' && after.status !== 'scrapped') return 'machine.switch_on';
  return 'machine.update';
}

export const machines: Resource = {
  path: 'machines',
  table: 'machine',
  kind: 'machine',
  order: 'code',
  columns: {
    code: 'code',
    category: 'category',
    cell: 'cell',
    area: 'area',
    location: 'location',
    segmentId: 'segment_id',
    groupId: 'group_id',
    criticality: 'criticality',
    make: 'make',
    model: 'model',
    serial: 'serial',
    year: 'year',
    status: 'status',
    controller: 'controller',
    controllerModel: 'controller_model',
    controllerSerial: 'controller_serial',
    purchasedOn: 'purchased_on',
    powerKw: 'power_kw',
    capacityKva: 'capacity_kva',
    assetCode: 'asset_code',
  },
  fixed: ['criticality', 'excludedFromProduction', 'hiddenFromBoard'],
  derive: machineMetadata,
  create: machineCreateSchema,
  patch: machinePatchSchema,
  switchTo: (active, before) => ({
    status: !active ? 'scrapped' : before.status === 'scrapped' ? 'active' : before.status,
  }),
  reply: machineReply,
  check: checkMachine,
  actionFor: machineAction,
  afterEdit: recordMove,
  // A new machine, or one that changed category, takes the PM types of its category (ADR 0278).
  afterSave: async (tx, tenantId) => {
    await syncPmTypePlans(tx, tenantId);
  },
};
