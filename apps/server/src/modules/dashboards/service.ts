import type { PoolClient } from 'pg';
import {
  DASHBOARDS_PER_PERSON,
  type Dashboard,
  type DashboardCreate,
  type DashboardItem,
  type DashboardUpdate,
  type DashboardsReply,
  type RoleDashboardsReply,
} from '@uptimo/shared';
import type { Role } from '@uptimo/domain';
import {
  DASHBOARD_ROLES,
  DEFAULT_DASHBOARDS,
  itemProblem,
  maySetRoleDashboards,
  visibleItems,
  type ItemProblem,
} from '@uptimo/domain/widgets';
import { refuse, type Refusal } from '../../kernel/index.js';
import { peopleByIds } from '../identity/index.js';
import { audit } from '../ops/index.js';
import {
  clearPersonDefault,
  countOwn,
  deleteDashboard,
  insertPersonal,
  lockPerson,
  selectForReader,
  selectForUpdate,
  selectRoleDefault,
  selectRoleDefaults,
  updateDashboard,
  upsertRoleDefault,
  type DashboardRow,
} from './repo.js';

/**
 * Who is asking: the plant, the login (for the audit line), the person (who owns dashboards) and the role (what they
 * may see). The guard lets no call through without a person: a shared phone first chooses who is using it.
 */
export interface Reader {
  tenantId: string;
  loginId: string;
  personId: string | null;
  role: Role;
  supportGrantId?: string | null;
}

type Names = ReadonlyMap<string, string>;
export type Outcome<T> = { ok: T } | { refusal: Refusal };

const PROBLEM: Record<ItemProblem, string> = {
  widget: 'This card is not in the catalogue',
  shape: 'This card cannot be drawn that way',
  forbidden: 'This role may not see this card',
  size: 'This card is too small to read at that size',
  grid: 'This card does not fit on the grid there',
  filter: 'This card does not take that filter',
};

/** The first card `role` may not save, as a 422 that names it; null when every card is fine. */
function itemsRefusal(items: readonly DashboardItem[], role: Role): Refusal | null {
  for (const [at, item] of items.entries()) {
    const problem = itemProblem(item, role);
    if (problem) return refuse(422, 'validation', PROBLEM[problem], `items.${at}`);
  }
  return null;
}

const notFound = (): Refusal => refuse(404, 'not_found', 'Unknown dashboard', 'id');

/**
 * A row as its reader gets it: only the cards the reader's own role may see, whoever owns the row (ADR 0120
 * decision 4), and whose it is from the reader's side.
 */
function shown(row: DashboardRow, reader: Reader, names: Names): Dashboard {
  const mine = row.ownerPersonId !== null && row.ownerPersonId === reader.personId;
  const owner = mine ? 'me' : row.ownerRole !== null ? 'role' : 'shared';
  const { items, omitted } = visibleItems(row.items, reader.role);
  return {
    id: row.id,
    name: row.name,
    owner,
    ownerRole: row.ownerRole as Role | null,
    // A shared dashboard names its owner.
    ownerName:
      owner === 'shared' && row.ownerPersonId ? (names.get(row.ownerPersonId) ?? null) : null,
    items,
    omitted,
    isDefault: row.isDefault,
    sharedWith: mine ? (row.sharedWith as Role[]) : [],
    editable: mine || (owner === 'role' && maySetRoleDashboards(reader.role)),
    source: 'saved',
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The role's default from code, for a plant whose admin has not saved one; null for a role that has no dashboard. */
function fromCode(role: Role, reader: Reader): Dashboard | null {
  const cards = DEFAULT_DASHBOARDS[role];
  if (!cards) return null;
  const { items, omitted } = visibleItems(cards, reader.role);
  return {
    id: null,
    name: role,
    owner: 'role',
    ownerRole: role,
    ownerName: null,
    items,
    omitted,
    isDefault: true,
    sharedWith: [],
    editable: maySetRoleDashboards(reader.role),
    source: 'code',
    updatedAt: null,
  };
}

/** The cards a role opens to in this plant: the admin's saved ones, else the ones in code, else none. */
async function roleItems(tx: PoolClient, role: Role): Promise<readonly DashboardItem[]> {
  const saved = (await selectRoleDefaults(tx)).find((row) => row.ownerRole === role);
  return saved?.items ?? DEFAULT_DASHBOARDS[role] ?? [];
}

/** The names of the people whose dashboards are shared with the reader, by person id. */
async function ownerNames(tx: PoolClient, tenantId: string, ids: string[]): Promise<Names> {
  if (ids.length === 0) return new Map();
  const people = await peopleByIds(tx, tenantId, [...new Set(ids)]);
  return new Map(people.map((person) => [person.id, person.name]));
}

/** `GET /dashboards`: the reader's own, their role's default, and the ones shared with their role. */
export async function listDashboards(tx: PoolClient, reader: Reader): Promise<DashboardsReply> {
  const rows = await selectForReader(tx, reader);
  const others = rows.flatMap((row) =>
    row.ownerPersonId !== null && row.ownerPersonId !== reader.personId ? [row.ownerPersonId] : [],
  );
  const names = await ownerNames(tx, reader.tenantId, others);
  const all = rows.map((row) => shown(row, reader, names));
  const saved = all.find((each) => each.owner === 'role' && each.isDefault);
  return {
    role: reader.role,
    canSetRoles: maySetRoleDashboards(reader.role),
    mine: all.filter((each) => each.owner === 'me'),
    roleDefault: saved ?? fromCode(reader.role, reader),
    shared: all.filter((each) => each.owner === 'shared'),
  };
}

/** `POST /dashboards`: a new dashboard of the person signed in; the first one opens first. */
export async function createDashboard(
  tx: PoolClient,
  reader: Reader,
  body: DashboardCreate,
): Promise<Outcome<Dashboard>> {
  if (reader.personId === null)
    return {
      refusal: refuse(409, 'conflict', 'Choose who is using this phone first'),
    };
  const refusal = itemsRefusal(body.items, reader.role);
  if (refusal) return { refusal };
  await lockPerson(tx, reader.personId);
  const held = await countOwn(tx, reader.personId);
  if (held >= DASHBOARDS_PER_PERSON)
    return {
      refusal: refuse(
        409,
        'conflict',
        `You already keep ${DASHBOARDS_PER_PERSON} dashboards. Delete one first`,
      ),
    };
  const isDefault = body.isDefault ?? held === 0;
  if (isDefault) await clearPersonDefault(tx, reader.personId);
  const row = await insertPersonal(tx, {
    tenantId: reader.tenantId,
    personId: reader.personId,
    name: body.name,
    items: body.items,
    isDefault,
    sort: held,
  });
  return { ok: shown(row, reader, new Map()) };
}

/** The reader's own dashboard by id, locked; a dashboard that is not theirs is not found, as if it did not exist. */
async function own(tx: PoolClient, reader: Reader, id: string): Promise<DashboardRow | null> {
  if (reader.personId === null) return null;
  await lockPerson(tx, reader.personId);
  const row = await selectForUpdate(tx, id);
  return row && row.ownerPersonId !== null && row.ownerPersonId === reader.personId ? row : null;
}

/** One audit line when the roles a dashboard is shared with change; none when the list is the same. */
async function recordShare(
  tx: PoolClient,
  reader: Reader,
  id: string,
  { before, after }: { before: string[]; after: string[] },
): Promise<void> {
  if ([...before].sort().join() === [...after].sort().join()) return;
  await audit.record(tx, {
    tenantId: reader.tenantId,
    loginId: reader.loginId,
    supportGrantId: reader.supportGrantId,
    action: 'dashboard.share',
    entity: 'dashboard',
    entityId: id,
    before: { sharedWith: before },
    after: { sharedWith: after },
  });
}

/** `PUT /dashboards/:id`: the owner changes its name, its cards, whether it opens first, or who it is shared with. */
export async function changeDashboard(
  tx: PoolClient,
  reader: Reader,
  id: string,
  body: DashboardUpdate,
): Promise<Outcome<Dashboard>> {
  const row = await own(tx, reader, id);
  if (!row || reader.personId === null) return { refusal: notFound() };
  if (body.items) {
    const refusal = itemsRefusal(body.items, reader.role);
    if (refusal) return { refusal };
  }
  const isDefault = body.isDefault ?? row.isDefault;
  if (isDefault && !row.isDefault) await clearPersonDefault(tx, reader.personId);
  const sharedWith = body.sharedWith ?? row.sharedWith;
  const saved = await updateDashboard(tx, id, {
    name: body.name ?? row.name,
    items: body.items ?? row.items,
    isDefault,
    sharedWith,
  });
  if (body.sharedWith)
    await recordShare(tx, reader, id, { before: row.sharedWith, after: sharedWith });
  return { ok: shown(saved, reader, new Map()) };
}

/** `DELETE /dashboards/:id`: the owner removes it, and with it every share of it. */
export async function removeDashboard(
  tx: PoolClient,
  reader: Reader,
  id: string,
): Promise<Outcome<true>> {
  const row = await own(tx, reader, id);
  if (!row) return { refusal: notFound() };
  await deleteDashboard(tx, id);
  return { ok: true };
}

/** `POST /dashboards/:id/reset`: the owner's dashboard takes the cards its role opens to in this plant. */
export async function resetDashboard(
  tx: PoolClient,
  reader: Reader,
  id: string,
): Promise<Outcome<Dashboard>> {
  const row = await own(tx, reader, id);
  if (!row) return { refusal: notFound() };
  const { items } = visibleItems(await roleItems(tx, reader.role), reader.role);
  const saved = await updateDashboard(tx, id, {
    name: row.name,
    items,
    isDefault: row.isDefault,
    sharedWith: row.sharedWith,
  });
  return { ok: shown(saved, reader, new Map()) };
}

/** `GET /dashboards/roles`: each role's default in this plant, saved or from code, for the admin who sets them. */
export async function listRoleDashboards(
  tx: PoolClient,
  reader: Reader,
): Promise<RoleDashboardsReply> {
  const saved = new Map((await selectRoleDefaults(tx)).map((row) => [row.ownerRole, row]));
  return {
    roles: DASHBOARD_ROLES.flatMap((role) => {
      const row = saved.get(role);
      const each = row ? shown(row, reader, new Map()) : fromCode(role, reader);
      return each ? [each] : [];
    }),
  };
}

const noDashboard = (): Refusal => refuse(422, 'validation', 'This role has no dashboard', 'role');

/**
 * `PUT /dashboards/roles/:role`: the admin saves what a whole role opens to. Every card must be one that role may
 * see, so a default never holds a card its own readers would have left out.
 */
export async function setRoleDashboard(
  tx: PoolClient,
  reader: Reader,
  role: Role,
  items: DashboardItem[],
): Promise<Outcome<Dashboard>> {
  if (!DASHBOARD_ROLES.includes(role)) return { refusal: noDashboard() };
  const refusal = itemsRefusal(items, role);
  if (refusal) return { refusal };
  const before = await selectRoleDefault(tx, role);
  const row = await upsertRoleDefault(tx, { tenantId: reader.tenantId, role, name: role, items });
  await audit.record(tx, {
    tenantId: reader.tenantId,
    loginId: reader.loginId,
    supportGrantId: reader.supportGrantId,
    action: 'dashboard.role-set',
    entity: 'dashboard',
    entityId: row.id,
    before: before ? { items: before.items } : null,
    after: { role, items },
  });
  return { ok: shown(row, reader, new Map()) };
}

/** `DELETE /dashboards/roles/:role`: the plant goes back to the default in code for that role. */
export async function resetRoleDashboard(
  tx: PoolClient,
  reader: Reader,
  role: Role,
): Promise<Outcome<Dashboard>> {
  const code = fromCode(role, reader);
  if (!code) return { refusal: noDashboard() };
  const before = await selectRoleDefault(tx, role);
  if (before) {
    await deleteDashboard(tx, before.id);
    await audit.record(tx, {
      tenantId: reader.tenantId,
      loginId: reader.loginId,
      supportGrantId: reader.supportGrantId,
      action: 'dashboard.role-reset',
      entity: 'dashboard',
      entityId: before.id,
      before: { role, items: before.items },
      after: null,
    });
  }
  return { ok: code };
}
