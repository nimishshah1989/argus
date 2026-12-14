import { capabilitiesOf } from '@uptimo/domain';
import type { LoginAdmin, LoginCreate, LoginPatch } from '@uptimo/shared';
import {
  accessRoleByKey,
  customRoleById,
  endSessions,
  grantsOf,
  hashPassword,
  insertLogin,
  lockAccessWrites,
  loginAdminById,
  loginCapabilities,
  otherAdminCount,
  personAdminById,
  updateLogin,
} from '../identity/index.js';
import { deleteSubscriptionsOf } from '../notifications/index.js';
import { audit } from '../ops/index.js';
import {
  done,
  fail,
  lastAdmin,
  lockAsAdmin,
  weakPassword,
  type Actor,
  type Outcome,
  type Tx,
} from './outcome.js';

/** What an audit row keeps of a login: never the password or its hash. */
function loginSnapshot(l: LoginAdmin) {
  return {
    username: l.username,
    role: l.role,
    accessRoleId: l.accessRoleId ?? null,
    shared: l.shared,
    personId: l.personId,
    cell: l.cell,
    active: l.active,
    mustChangePassword: l.mustChangePassword,
  };
}

const SHARED_ADMIN = 'A shared login cannot be an admin: admin actions must name a person';

/** No plant-made role is named: the role stays, or the same built-in one is sent back, or another one is given. */
function builtInAsk(
  ask: { role?: string; accessRoleId?: string | null },
  before?: LoginAdmin,
): { role?: string; accessRoleId?: string | null } {
  if (ask.role === undefined && ask.accessRoleId === undefined) return {};
  const keepsMade =
    ask.accessRoleId === undefined && Boolean(before?.accessRoleId) && ask.role === before?.role;
  return keepsMade ? { role: ask.role } : { role: ask.role, accessRoleId: null };
}

/**
 * Which role a login is to hold. A plant-made role (`accessRoleId`, ADR 0130) and the built-in `role` are settled
 * together: naming a plant-made role whose base is not the `role` sent with it is refused, and naming a different
 * built-in `role` alone takes the login off its plant-made one. A form that sends back the same built-in `role`
 * and no `accessRoleId` (the Logins form) leaves the plant-made role where it is.
 */
async function wantedRole(
  tx: Tx,
  actor: Actor,
  ask: { role?: string; accessRoleId?: string | null },
  before?: LoginAdmin,
): Promise<{ role?: string; accessRoleId?: string | null } | Outcome<never>> {
  if (!ask.accessRoleId) return builtInAsk(ask, before);
  // the same lock a role's deletion takes, so the role cannot go between this look and the write
  await lockAccessWrites(tx, actor.tenantId);
  const made = await customRoleById(tx, actor.tenantId, ask.accessRoleId);
  if (!made) return fail(404, 'not_found', 'Unknown role', 'accessRoleId');
  if (ask.role !== undefined && ask.role !== made.base)
    return fail(422, 'validation', `That role works like ${made.base}`, 'role');
  return { role: made.base, accessRoleId: made.id };
}

/** The rights over people and access themselves: the ones a login must hold before it can hand them out. */
const PEOPLE_RIGHTS = capabilitiesOf('people');

/**
 * Nobody hands out more say over people and access than they hold (ADR 0130): a login that may manage logins but
 * not, say, change the access map cannot put itself or anyone else on a role that can. Asked only when the role a
 * login holds is being set or changed.
 */
async function outranksActor(
  tx: Tx,
  actor: Actor,
  wanted: { role?: string; accessRoleId?: string | null },
): Promise<Outcome<never> | null> {
  if (wanted.role === undefined) return null;
  const mine = await loginCapabilities(tx, actor.loginId);
  const held = mine ? grantsOf(mine) : [];
  const target = wanted.accessRoleId
    ? await customRoleById(tx, actor.tenantId, wanted.accessRoleId)
    : ((await accessRoleByKey(tx, actor.tenantId, wanted.role)) ?? { role: wanted.role });
  const gives = target ? grantsOf({ role: wanted.role, ...target }) : [];
  const beyond = PEOPLE_RIGHTS.some((right) => gives.includes(right) && !held.includes(right));
  return beyond
    ? fail(
        403,
        'forbidden',
        'You cannot give a role that holds more say over people than yours',
        'role',
      )
    : null;
}

export async function createLogin(
  tx: Tx,
  actor: Actor,
  body: LoginCreate,
): Promise<Outcome<LoginAdmin>> {
  if (body.shared && body.role === 'admin') return fail(422, 'validation', SHARED_ADMIN, 'role');
  const weak = weakPassword(body.temporaryPassword, body.username, 'temporaryPassword');
  if (weak) return weak;
  const denied = await lockAsAdmin(tx, actor);
  if (denied) return denied;
  const wanted = await wantedRole(tx, actor, body);
  if ('status' in wanted) return wanted;
  const beyond = await outranksActor(tx, actor, { role: body.role, ...wanted });
  if (beyond) return beyond;
  const personId = body.personId ?? null;
  if (personId) {
    const person = await personAdminById(tx, personId);
    if (!person) return fail(404, 'not_found', 'Unknown person', 'personId');
    if (!person.active) return fail(409, 'conflict', 'That person is switched off', 'personId');
  }
  const login = await insertLogin(
    tx,
    actor.tenantId,
    {
      username: body.username,
      role: body.role,
      personId,
      cell: body.cell ?? null,
      accessRoleId: wanted.accessRoleId,
    },
    await hashPassword(body.temporaryPassword),
  );
  await audit.record(tx, {
    ...actor,
    action: 'login.create',
    entity: 'login',
    entityId: login.id,
    before: null,
    after: loginSnapshot(login),
  });
  return done(login, 201);
}

function loginAction(before: LoginAdmin, patch: LoginPatch): string {
  if (patch.active === false) return 'login.disable';
  if (patch.active === true && !before.active) return 'login.enable';
  return patch.temporaryPassword ? 'login.reset_password' : 'login.update';
}

/** A form sends the fixed fields back; they may be the same, never different. */
function fixedFieldProblem(before: LoginAdmin, patch: LoginPatch): Outcome<never> | null {
  const sent = { username: patch.username, shared: patch.shared, personId: patch.personId };
  for (const [key, value] of Object.entries(sent))
    if (value !== undefined && value !== before[key as keyof typeof sent])
      return fail(422, 'validation', `${key} cannot be changed here`, key);
  return null;
}

/** What a request may not ask for, judged from the request and the login as it stands. */
function loginPatchShape(before: LoginAdmin, patch: LoginPatch): Outcome<never> | null {
  if (before.shared && patch.role === 'admin') return fail(422, 'validation', SHARED_ADMIN, 'role');
  if (patch.cell && !before.shared)
    return fail(422, 'validation', 'Only a shared login has a cell', 'cell');
  if (patch.active === true && !before.active && !patch.temporaryPassword)
    return fail(
      422,
      'validation',
      'Give a new temporary password to switch a login on',
      'temporaryPassword',
    );
  return patch.temporaryPassword
    ? weakPassword(patch.temporaryPassword, before.username, 'temporaryPassword')
    : null;
}

/** The built-in admin role is what keeps a plant in charge of itself; a plant-made role is not it. */
function leavesBuiltInAdmin(
  before: LoginAdmin,
  patch: LoginPatch,
  accessRoleId?: string | null,
): boolean {
  if (before.role !== 'admin' || before.accessRoleId || !before.active) return false;
  const demoted = (patch.role !== undefined && patch.role !== 'admin') || Boolean(accessRoleId);
  return patch.active === false || demoted;
}

/** What the rest of the plant makes impossible: an off person, or no admin left. */
async function loginPatchConflict(
  tx: Tx,
  before: LoginAdmin,
  patch: LoginPatch,
  accessRoleId?: string | null,
) {
  const turningOn = patch.active === true && !before.active;
  if (turningOn && before.personId && !(await personAdminById(tx, before.personId))?.active)
    return fail(409, 'conflict', 'Switch the person on first', 'active');
  const leaves = leavesBuiltInAdmin(before, patch, accessRoleId);
  return leaves && (await otherAdminCount(tx, [before.id])) === 0 ? lastAdmin() : null;
}

/** Ends every sign-in and phone of a login that was switched off or got a new password. */
async function endLoginAccess(tx: Tx, id: string, patch: LoginPatch) {
  const ends = patch.active === false || patch.temporaryPassword !== undefined;
  if (!ends) return undefined;
  return {
    devicesRemoved: await deleteSubscriptionsOf(tx, [id]),
    sessionsEnded: await endSessions(tx, [id]),
  };
}

/** One audit row for the request, unless it changed nothing. */
async function auditLoginChange(
  tx: Tx,
  actor: Actor,
  change: {
    before: LoginAdmin;
    after: LoginAdmin;
    patch: LoginPatch;
    effects?: { sessionsEnded: number; devicesRemoved: number };
  },
): Promise<void> {
  const { before, after, patch, effects } = change;
  const ended = (effects?.sessionsEnded ?? 0) + (effects?.devicesRemoved ?? 0) > 0;
  const same = JSON.stringify(loginSnapshot(before)) === JSON.stringify(loginSnapshot(after));
  if (!ended && same && patch.temporaryPassword === undefined) return;
  await audit.record(tx, {
    ...actor,
    action: loginAction(before, patch),
    entity: 'login',
    entityId: after.id,
    before: loginSnapshot(before),
    after: { ...loginSnapshot(after), ...effects },
  });
}

/** The role an edit leaves the login on, refused when it is one the editor may not give. */
async function newRole(
  tx: Tx,
  actor: Actor,
  patch: LoginPatch,
  before: LoginAdmin,
): Promise<{ role?: string; accessRoleId?: string | null } | Outcome<never>> {
  const wanted = await wantedRole(tx, actor, patch, before);
  if ('status' in wanted || wanted.role === undefined) return wanted;
  const roleMoved = wanted.role !== before.role;
  const madeMoved =
    wanted.accessRoleId !== undefined && wanted.accessRoleId !== (before.accessRoleId ?? null);
  const beyond = roleMoved || madeMoved ? await outranksActor(tx, actor, wanted) : null;
  return beyond ?? wanted;
}

export async function patchLogin(
  tx: Tx,
  actor: Actor,
  id: string,
  patch: LoginPatch,
): Promise<Outcome<LoginAdmin>> {
  const denied = await lockAsAdmin(tx, actor);
  if (denied) return denied;
  const before = await loginAdminById(tx, id);
  if (!before) return fail(404, 'not_found', 'Unknown login');
  const wanted = await newRole(tx, actor, patch, before);
  if ('status' in wanted) return wanted;
  // judged on the role the login ends up working like, whichever way it was named
  const asked = { ...patch, role: (wanted.role ?? patch.role) as LoginPatch['role'] };
  const refusal =
    fixedFieldProblem(before, asked) ??
    loginPatchShape(before, asked) ??
    (await loginPatchConflict(tx, before, asked, wanted.accessRoleId));
  if (refusal) return refusal;
  const after = await updateLogin(tx, id, {
    role: asked.role,
    accessRoleId: wanted.accessRoleId,
    cell: patch.cell,
    disabled: patch.active === undefined ? undefined : !patch.active,
    passwordHash: patch.temporaryPassword && (await hashPassword(patch.temporaryPassword)),
  });
  // Written first, so a sign-in being made right now has finished and is ended here, whatever it was.
  const effects = await endLoginAccess(tx, id, patch);
  await auditLoginChange(tx, actor, { before, after, patch, effects });
  return done(after);
}
