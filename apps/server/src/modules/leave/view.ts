import type { PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { mayCancelLeave, stepsFor, waitingStep, whyNotSign } from '@uptimo/domain/approvals';
import type { Role } from '@uptimo/domain';
import { DEFAULT_APPROVAL_STEPS, type ApprovalStep } from '@uptimo/shared/approval-steps';
import type { LeaveRequest, LeaveSettings } from '@uptimo/shared/leave';
import { type Refusal } from '../../kernel/index.js';
import { loginNames, peopleByIds } from '../identity/index.js';
import { approvalStepsOf, leaveSettingsOf, plantToday } from '../plant/index.js';
import { type LeaveRecord } from './repo.js';

/** Who is asking (ADR 0431). */
export interface LeaveActor {
  tenantId: string;
  loginId: string;
  personId: string | null;
  role: Role;
  shared: boolean;
}

export interface LeaveCall {
  tx: PoolClient;
  actor: LeaveActor;
  boss: PgBoss | null;
  now: Date;
}

export type Outcome<T> = { ok: T; refusal?: undefined } | { ok?: undefined; refusal: Refusal };

const FILERS: readonly Role[] = ['supervisor', 'head', 'plant_head', 'admin'];

/** Supervisors and up ask for leave for a worker who has no login of their own. Never a shared phone. */
export const mayFileForOthers = (a: LeaveActor): boolean => !a.shared && FILERS.includes(a.role);

export const isOwner = (a: LeaveActor, r: LeaveRecord): boolean =>
  r.personId === a.personId || r.filedByLoginId === a.loginId;

export interface Ctx {
  settings: LeaveSettings;
  steps: ApprovalStep[];
  names: ReadonlyMap<string, string>;
  logins: ReadonlyMap<string, string>;
  today: string;
}

export const signerCheck = (a: LeaveActor, r: LeaveRecord, steps: ApprovalStep[]) => ({
  steps,
  signoffs: r.signoffs,
  size: r.days,
  role: a.role,
  loginId: a.loginId,
  isOwner: isOwner(a, r),
  shared: a.shared,
  waiting: r.status === 'waiting',
});

/**
 * The reason is the person's own: it goes to them, to whoever filed it, to anyone who signed it or may sign a step of
 * it, and to the admin. A supervisor reading the team's away list never gets it.
 */
export function maySeeReason(a: LeaveActor, r: LeaveRecord, steps: ApprovalStep[]): boolean {
  if (isOwner(a, r) || a.role === 'admin') return true;
  if (r.signoffs.some((s) => s.by_login === a.loginId)) return true;
  const waiting = r.status === 'waiting' ? waitingStep(steps, r.signoffs, r.days) : null;
  return [...stepsFor(steps, r.days), ...(waiting ? [waiting] : [])].some((s) =>
    (s.roles as readonly string[]).includes(a.role),
  );
}

function signoffViews(r: LeaveRecord, c: Ctx): LeaveRequest['signoffs'] {
  // The default step first: a request whose steps were taken out is signed on it (waitingStep).
  const labels = new Map([...DEFAULT_APPROVAL_STEPS, ...c.steps].map((s) => [s.key, s.label]));
  return r.signoffs.map((s) => ({
    step: s.step,
    stepLabel: labels.get(s.step) ?? s.step,
    decision: s.decision,
    byName: c.logins.get(s.by_login) ?? '',
    at: s.at,
    note: s.note,
  }));
}

const filerName = (r: LeaveRecord, c: Ctx): string | null =>
  r.filedForOther && r.filedByLoginId ? (c.logins.get(r.filedByLoginId) ?? null) : null;

export function view(a: LeaveActor, r: LeaveRecord, c: Ctx): LeaveRequest {
  const waiting = r.status === 'waiting' ? waitingStep(c.steps, r.signoffs, r.days) : null;
  return {
    id: r.id,
    personId: r.personId,
    personName: c.names.get(r.personId) ?? '',
    typeCode: r.typeCode,
    typeLabel: c.settings.types.find((t) => t.code === r.typeCode)?.label ?? r.typeCode,
    from: r.from,
    to: r.to,
    halfDay: r.halfDay,
    days: r.days,
    reason: maySeeReason(a, r, c.steps) ? r.reason : null,
    status: r.status,
    signoffs: signoffViews(r, c),
    waitingOn: waiting?.label ?? null,
    canSign: r.status === 'waiting' && whyNotSign(signerCheck(a, r, c.steps)) === null,
    canCancel: isOwner(a, r) && mayCancelLeave(r.status, r.from, c.today),
    filedByName: filerName(r, c),
    createdAt: r.createdAt,
  };
}

export async function contextFor(call: LeaveCall, rows: readonly LeaveRecord[]): Promise<Ctx> {
  const { tx, actor } = call;
  const [settings, { steps }, today] = await Promise.all([
    leaveSettingsOf(tx, actor.tenantId),
    approvalStepsOf(tx, actor.tenantId, 'leave'),
    plantToday(tx, actor.tenantId, call.now),
  ]);
  const people = await peopleByIds(tx, actor.tenantId, [...new Set(rows.map((r) => r.personId))]);
  const loginIds = new Set<string>();
  for (const r of rows) {
    if (r.filedByLoginId) loginIds.add(r.filedByLoginId);
    for (const s of r.signoffs) loginIds.add(s.by_login);
  }
  return {
    settings,
    steps,
    names: new Map(people.map((p) => [p.id, p.name])),
    logins: await loginNames(tx, [...loginIds]),
    today,
  };
}
