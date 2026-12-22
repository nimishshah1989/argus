import type { PoolClient } from 'pg';
import { peopleOnSharedPhones, peopleWithRole } from '../identity/index.js';
import { notify, type NotifyKind } from '../notifications/index.js';
import type { PmEnv } from './core.js';
import type { OccurrenceRow } from './repo/occurrences.js';

/**
 * Who hears what about a planned PM date (ADR 0095). Production is the supervisors of the machine's cell and the
 * plant head; maintenance is the head. A supervisor is reached two ways: a personal login (it has no cell, so it
 * covers every cell), and a cell's shared login through the person using that phone now. A message goes to people
 * who are still on, never to the person who made the move: they know. A row holds ids only.
 */

const PRODUCTION_ALL = ['plant_head'] as const;
const MAINTENANCE_HEAD = ['head'] as const;

async function production(
  client: PoolClient,
  tenantId: string,
  cell: string | null,
): Promise<string[]> {
  return [
    ...new Set([
      ...(await peopleWithRole(client, tenantId, ['supervisor'], cell)),
      ...(await peopleOnSharedPhones(client, tenantId, 'supervisor', cell)),
      ...(await peopleWithRole(client, tenantId, PRODUCTION_ALL)),
    ]),
  ];
}

async function tell(
  client: PoolClient,
  env: PmEnv,
  message: { to: readonly string[]; kind: NotifyKind; key: string },
): Promise<number> {
  const to = message.to.filter((person) => person !== env.actor.personId);
  const told = await notify(client, env.boss, {
    tenantId: env.tenantId,
    to,
    kind: message.kind,
    dedupeKey: message.key,
    now: env.now,
  });
  return told.filter((one) => one.created).length;
}

/**
 * A key that names one move: the date's id, its day and the instant of the move. The row's lock lets a move happen
 * once, so the instant makes a second notice for the same day (moved away and back) a new message, not a repeat.
 */
const moveKey = (name: string, occ: OccurrenceRow, env: PmEnv): string =>
  `pm-${name}:${occ.id}:${occ.plannedOn}:${env.now.getTime()}`;

/** The notice-days notice: production is asked to confirm the date. */
export const tellProductionNotice = async (
  client: PoolClient,
  env: PmEnv,
  occ: OccurrenceRow,
  cell: string | null,
): Promise<number> =>
  tell(client, env, {
    to: await production(client, env.tenantId, cell),
    kind: 'pm.notice',
    key: moveKey('notice', occ, env),
  });

/** Maintenance moved a date production already knew of: production is told now and asked again by the daily run. */
export const tellProductionMoved = async (
  client: PoolClient,
  env: PmEnv,
  occ: OccurrenceRow,
  cell: string | null,
): Promise<number> =>
  tell(client, env, {
    to: await production(client, env.tenantId, cell),
    kind: 'pm.moved',
    key: moveKey('moved', occ, env),
  });

/** Production confirmed the date, or named another one: the maintenance head is told. */
export const tellMaintenance = async (
  client: PoolClient,
  env: PmEnv,
  occ: OccurrenceRow,
  kind: 'pm.confirmed' | 'pm.date_proposed',
): Promise<number> =>
  tell(client, env, {
    to: await peopleWithRole(client, env.tenantId, MAINTENANCE_HEAD),
    kind,
    key: moveKey(kind.slice(3), occ, env),
  });

/**
 * The date is locked and has people: each of them is told once per date and day. The key carries no instant, so
 * saving the same list again, or unlocking and locking again on the same day, tells nobody twice.
 */
export const tellAssigned = (
  client: PoolClient,
  env: PmEnv,
  occ: OccurrenceRow,
  personIds: readonly string[],
): Promise<number> =>
  tell(client, env, {
    to: personIds,
    kind: 'pm.assigned',
    key: `pm-assigned:${occ.id}:${occ.plannedOn}`,
  });

/** A locked date's day has come (ADR 0276): its people are told once that day; nobody's job is raised for them. */
export const tellDue = (
  client: PoolClient,
  env: PmEnv,
  occ: OccurrenceRow,
  personIds: readonly string[],
): Promise<number> =>
  tell(client, env, { to: personIds, kind: 'pm.due', key: `pm-due:${occ.id}:${occ.plannedOn}` });

/** The planned day has come and production has not confirmed: the maintenance head is told once for that day. */
export const tellUnconfirmed = async (
  client: PoolClient,
  env: PmEnv,
  occ: OccurrenceRow,
): Promise<number> =>
  tell(client, env, {
    to: await peopleWithRole(client, env.tenantId, MAINTENANCE_HEAD),
    kind: 'pm.unconfirmed',
    key: `pm-unconfirmed:${occ.id}:${occ.plannedOn}`,
  });
