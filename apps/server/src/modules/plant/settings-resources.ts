import type { PoolClient } from 'pg';
import type { ZodType } from 'zod';
import type { ActorContext } from '@uptimo/domain';
import {
  groupCreateSchema,
  groupPatchSchema,
  segmentCreateSchema,
  segmentPatchSchema,
  shiftCreateSchema,
  shiftPatchSchema,
} from '@uptimo/shared';
import { clock, machines, SEGMENT_OFF } from './settings-machine.js';
import { pmPlans } from './settings-pm.js';
import { pmTypes } from './settings-pm-types.js';
import { registers } from './settings-registers.js';
import { serviceTypes } from './settings-service-types.js';
import {
  exists,
  hasOtherActiveShift,
  segmentHasLiveMachines,
  segmentIsOn,
  type Row,
  type Scope,
  type Store,
} from './repo/plant-settings.js';
import { plantClock, plantToday } from './repo/reads.js';

export { plantClock, plantToday };

type Db = Pick<PoolClient, 'query'>;
type Reply = Record<string, unknown>;
/** A rule the values break: 422 by default, 409 when the plant's own state is the reason, 404 when the row named does not exist here. */
export type Problem = { field: string; message: string; conflict?: boolean; missing?: boolean };

/** One settings screen's resource: what the generic list, create and edit routes need to know. */
export interface Resource {
  path: string;
  /** The audit entity; for a resource without its own `store` it is also the table (one of the plant's own). */
  table: string;
  /** Set by a resource of another module, which reads and writes its own tables itself. */
  store?: Store;
  /** Set when one table holds several lists (`list_item`): only that list's rows are visible and written. */
  scope?: Scope;
  /** Prefix of the audit action: `machine.create`, `group.update`. */
  kind: string;
  order: string;
  /** Request key to column. A key not listed is never written. */
  columns: Record<string, string>;
  /** Keys a form may send back unchanged but never change (the code history names, a link with its own route). */
  fixed?: readonly string[];
  /** Absent for a resource that is one row made by its first read: it has no POST. */
  create?: ZodType<Reply, unknown>;
  patch: ZodType<Reply, unknown>;
  /** The reply always carries `active`, the one switch the generated screen shows. */
  reply: (row: Row) => Reply;
  /** The key a repeated value breaks (a 409 names it); `code` unless the resource has another. */
  uniqueField?: string;
  /** The 409 text for a repeat, when "That code is already used" does not read right for this resource. */
  taken?: string;
  /** Who may use it (DOMAIN §3); head and admin (the lists cell) unless the resource has its own cell. */
  can?: (actor: ActorContext) => boolean;
  /** What `active: true/false` changes for this resource; none when it has no switch. */
  switchTo?: (active: boolean, before: Reply) => Reply;
  /** The values as they would be after the write; a message when they break a rule of the plant. */
  check?: (
    tx: PoolClient,
    merged: Reply,
    edit: Proposed | undefined,
    tenantId: string,
  ) => Promise<Problem | null>;
  /** Columns worked out from the values, never typed by a person. */
  derive?: (merged: Reply) => Record<string, unknown>;
  actionFor?: (before: Reply, after: Reply) => string;
  /** Runs before the list is read and before a row is created, in that transaction (the ladder seeds here). */
  prepare?: (tx: PoolClient, who: { tenantId: string; loginId: string }) => Promise<void>;
  /** What a list asks for in its query string (`?from&to`); a problem is a 422. The store's `all` receives the filter. */
  listFilter?: (
    tx: PoolClient,
    tenantId: string,
    query: Record<string, unknown>,
  ) => Promise<Problem | Record<string, unknown>>;
  /** Runs inside the edit's transaction once the row is written. */
  afterEdit?: (tx: Db, edit: Edit) => Promise<void>;
  /** Runs inside the transaction of a create or an edit that changed something, once the row is written. */
  afterSave?: (tx: PoolClient, tenantId: string) => Promise<void>;
}

export interface Edit {
  tenantId: string;
  before: Reply;
  after: Reply;
  patch: Reply;
}

/** What an edit asks for, seen before anything is written. */
export interface Proposed {
  tenantId: string;
  before: Reply;
  patch: Reply;
}

const segments: Resource = {
  path: 'segments',
  table: 'segment',
  kind: 'segment',
  order: 'sort, code',
  columns: {
    code: 'code',
    name: 'name',
    sort: 'sort',
    showOnBoard: 'show_on_board',
    groupBy: 'group_by',
    active: 'active',
  },
  create: segmentCreateSchema,
  patch: segmentPatchSchema,
  reply: (row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    sort: row.sort,
    showOnBoard: row.show_on_board,
    groupBy: row.group_by,
    active: row.active,
  }),
  fixed: ['code'],
  switchTo: (active) => ({ active }),
  check: async (tx, _merged, edit) => {
    if (edit?.patch.active !== false || edit.before.active === false) return null;
    return (await segmentHasLiveMachines(tx, edit.before.id as string))
      ? {
          field: 'active',
          message: 'Move or switch off the machines in this segment first',
          conflict: true,
        }
      : null;
  },
};

const groups: Resource = {
  path: 'groups',
  table: 'machine_group',
  kind: 'group',
  order: 'sort, code',
  columns: { segmentId: 'segment_id', code: 'code', name: 'name', sort: 'sort', hidden: 'hidden' },
  create: groupCreateSchema,
  patch: groupPatchSchema,
  reply: (row) => ({
    id: row.id,
    segmentId: row.segment_id,
    code: row.code,
    name: row.name,
    sort: row.sort,
    hidden: row.hidden,
    active: !row.hidden,
  }),
  fixed: ['code', 'segmentId'],
  switchTo: (active) => ({ hidden: !active }),
  check: async (tx, g, edit) => {
    const segmentId = g.segmentId as string;
    if (!(await exists(tx, 'segment', segmentId))) {
      return { field: 'segmentId', message: 'Unknown segment' };
    }
    const entering = !edit || edit.patch.hidden === false;
    return entering && !(await segmentIsOn(tx, segmentId)) ? SEGMENT_OFF : null;
  },
};

const shifts: Resource = {
  path: 'shifts',
  table: 'shift',
  kind: 'shift',
  order: 'code',
  columns: {
    code: 'code',
    name: 'name',
    startsAt: 'starts_at',
    endsAt: 'ends_at',
    active: 'active',
  },
  create: shiftCreateSchema,
  patch: shiftPatchSchema,
  reply: (row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    startsAt: clock(row.starts_at),
    endsAt: clock(row.ends_at),
    crossesMidnight: row.crosses_midnight,
    active: row.active,
  }),
  fixed: ['code'],
  switchTo: (active) => ({ active }),
  check: async (tx, s, edit) => {
    if (s.startsAt === s.endsAt) {
      return { field: 'endsAt', message: 'A shift cannot end when it starts' };
    }
    if (edit?.patch.active !== false || edit.before.active === false) return null;
    return (await hasOtherActiveShift(tx, edit.before.id as string))
      ? null
      : {
          field: 'active',
          message: 'A plant keeps at least one shift switched on',
          conflict: true,
        };
  },
  derive: (s) => ({ crosses_midnight: (s.endsAt as string) < (s.startsAt as string) }),
};

export const RESOURCES: readonly Resource[] = [
  machines,
  segments,
  groups,
  shifts,
  pmPlans,
  pmTypes,
  registers,
  serviceTypes,
];
