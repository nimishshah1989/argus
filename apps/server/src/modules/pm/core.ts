import type { PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import {
  pmMove,
  type PmAction,
  type PmMoveInput,
  type PmRefusalCode,
} from '@uptimo/domain/pm-lifecycle';
import { pmNoticeDaysOf, PM_NOTICE_DAYS_SETTING, pmToleranceDays } from '@uptimo/shared';
import { refuse, type Refusal } from '../../kernel/index.js';
import { audit } from '../ops/index.js';
import { plantToday, setting, type PmPlan } from '../plant/index.js';
import { assignmentsOf, replaceAssignments } from './repo/assignments.js';
import {
  dayTaken,
  saveOccurrence,
  saveOccurrenceDay,
  type OccurrenceRow,
} from './repo/occurrences.js';

/** The audit entity of a planned PM date, and the prefix of every action on it. */
export const PM_ENTITY = 'pm_occurrence';

/** Who moves a date. The daily job and a ticket's own close have no login and no person. */
export interface PmActor {
  loginId: string | null;
  personId: string | null;
  supportGrantId?: string | null;
}

export const SYSTEM: PmActor = { loginId: null, personId: null };

/** What every move in one transaction shares: the plant, its day, its notice window and who acts. */
export interface PmEnv {
  /** The plant's transaction every move of this request or run is written in. */
  client: PoolClient;
  tenantId: string;
  now: Date;
  today: string;
  noticeDays: number;
  actor: PmActor;
  /** Null records a notice without queueing its send (a test, or a caller that sends itself). */
  boss: PgBoss | null;
}

export async function pmEnv(
  client: PoolClient,
  base: Pick<PmEnv, 'tenantId' | 'now' | 'actor' | 'boss'>,
): Promise<PmEnv> {
  return {
    ...base,
    client,
    today: await plantToday(client, base.tenantId, base.now),
    noticeDays: pmNoticeDaysOf(await setting(client, base.tenantId, PM_NOTICE_DAYS_SETTING)),
  };
}

/** The tolerance of a date: its plan's interval decides it; a plan that is gone is judged as a long one. */
export const toleranceOf = (plan: PmPlan | undefined): number =>
  pmToleranceDays(plan?.intervalDays ?? null);

const STATUS: Record<PmRefusalCode, number> = {
  wrong_state: 409,
  too_early: 409,
  has_ticket: 409,
  no_ticket: 409,
  not_due: 409,
  bad_date: 422,
};

export const DAY_TAKEN = refuse(
  409,
  'conflict',
  'This machine already has a PM date on that day',
  'plannedOn',
);

export interface MoveExtra extends Pick<PmMoveInput, 'newDate' | 'ticketId' | 'byJob' | 'doneOn'> {
  /** The person's own words; kept in the audit entry only. */
  reason?: string;
  toleranceDays: number;
}

const moveInput = (env: PmEnv, extra: MoveExtra): PmMoveInput => ({
  today: env.today,
  now: env.now,
  noticeDays: env.noticeDays,
  toleranceDays: extra.toleranceDays,
  actorPersonId: env.actor.personId,
  newDate: extra.newDate,
  ticketId: extra.ticketId,
  byJob: extra.byJob,
  doneOn: extra.doneOn,
});

/** Whether the rule would allow the move, without writing: asked before a job is raised for a start. */
export function moveRefusal(
  env: PmEnv,
  occ: OccurrenceRow,
  action: PmAction,
  extra: MoveExtra,
): Refusal | null {
  const result = pmMove(occ, action, moveInput(env, extra));
  if (result.ok) return null;
  return refuse(
    STATUS[result.code],
    result.code === 'bad_date' ? 'validation' : 'conflict',
    result.message,
    result.code === 'bad_date' ? 'plannedOn' : undefined,
  );
}

/** One audit entry per move: from and to state, from and to date, who acted and why. */
export async function auditPm(
  client: PoolClient,
  env: PmEnv,
  entry: {
    id: string;
    action: string;
    before: Record<string, unknown> | null;
    after: Record<string, unknown>;
    reason?: string;
  },
): Promise<void> {
  await audit.record(client, {
    tenantId: env.tenantId,
    loginId: env.actor.loginId,
    supportGrantId: env.actor.supportGrantId,
    action: `${PM_ENTITY}.${entry.action}`,
    entity: PM_ENTITY,
    entityId: entry.id,
    before: entry.before,
    after: {
      ...entry.after,
      by: env.actor.personId,
      ...(entry.reason ? { reason: entry.reason } : {}),
    },
  });
}

const facts = (occ: OccurrenceRow): Record<string, unknown> => ({
  state: occ.state,
  plannedOn: occ.plannedOn,
  ticketId: occ.ticketId,
});

/**
 * One move on a date whose row the caller has locked: asks the lifecycle rule, stores its answer and writes the
 * audit entry, all in the caller's transaction. A refusal has written nothing. A move to another day takes the
 * people off the date: they were planned for the old day, and the new one has to be checked again.
 */
export async function movePm(
  env: PmEnv,
  occ: OccurrenceRow,
  action: PmAction,
  extra: MoveExtra,
): Promise<OccurrenceRow | Refusal> {
  const { client } = env;
  const result = pmMove(occ, action, moveInput(env, extra));
  if (!result.ok) return moveRefusal(env, occ, action, extra) as Refusal;
  const next: OccurrenceRow = { ...occ, ...result.next };
  const dayChanged = next.plannedOn !== occ.plannedOn;
  let removed: string[] = [];
  if (dayChanged) {
    if (await dayTaken(client, env.tenantId, occ, next.plannedOn)) return DAY_TAKEN;
    if (!(await saveOccurrenceDay(client, env.tenantId, occ.id, next))) return DAY_TAKEN;
    removed = (await assignmentsOf(client, env.tenantId, [occ.id])).map((a) => a.personId);
    if (removed.length > 0) await replaceAssignments(client, env.tenantId, occ.id, []);
  } else await saveOccurrence(client, env.tenantId, occ.id, next);
  await auditPm(client, env, {
    id: occ.id,
    action,
    before: facts(occ),
    after: { ...facts(next), ...(removed.length > 0 ? { unassigned: removed } : {}) },
    reason: extra.reason,
  });
  return next;
}

export const isRefusal = (value: object): value is Refusal => 'status' in value && 'body' in value;
