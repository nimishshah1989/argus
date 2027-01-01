import type { PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import {
  approvalStatus,
  leaveBalance,
  leaveDays,
  leaveProblem,
  leaveYearOf,
  mayCancelLeave,
  nextStep,
  sign,
  stepsFor,
  whyNotSign,
  type LeaveProblem,
  type SignRefusal,
} from '@uptimo/domain/approvals';
import type { Role } from '@uptimo/domain';
import type { ApprovalStep, Signoff } from '@uptimo/shared/approval-steps';
import type {
  LeaveFile,
  LeaveHomeReply,
  LeaveRequest,
  LeaveSettings,
  LeaveSign,
  LeaveTeamReply,
} from '@uptimo/shared/leave';
import { refuse, type Refusal } from '../../kernel/index.js';
import {
  activePeople,
  activePerson,
  loginNames,
  peopleByIds,
  peopleInRoles,
} from '../identity/index.js';
import { notify } from '../notifications/index.js';
import { audit } from '../ops/index.js';
import { approvalStepsOf, leaveSettingsOf, plantToday } from '../plant/index.js';
import {
  cancelLeave,
  insertLeave,
  leaveById,
  leaveFiledBy,
  leaveOfPerson,
  liveLeaveBetween,
  saveSignoffs,
  waitingLeave,
  type LeaveRecord,
} from './repo.js';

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

const isOwner = (a: LeaveActor, r: LeaveRecord): boolean =>
  r.personId === a.personId || r.filedByLoginId === a.loginId;

interface Ctx {
  settings: LeaveSettings;
  steps: ApprovalStep[];
  names: ReadonlyMap<string, string>;
  logins: ReadonlyMap<string, string>;
  today: string;
}

const signerCheck = (a: LeaveActor, r: LeaveRecord, steps: ApprovalStep[]) => ({
  steps,
  signoffs: r.signoffs,
  size: r.days,
  role: a.role,
  loginId: a.loginId,
  isOwner: isOwner(a, r),
  shared: a.shared,
});

/**
 * The reason is the person's own: it goes to them, to whoever filed it, to anyone who signed it or may sign a step of
 * it, and to the admin. A supervisor reading the team's away list never gets it.
 */
function maySeeReason(a: LeaveActor, r: LeaveRecord, steps: ApprovalStep[]): boolean {
  if (isOwner(a, r) || a.role === 'admin') return true;
  if (r.signoffs.some((s) => s.by_login === a.loginId)) return true;
  return stepsFor(steps, r.days).some((s) => (s.roles as readonly string[]).includes(a.role));
}

function signoffViews(r: LeaveRecord, c: Ctx): LeaveRequest['signoffs'] {
  const labels = new Map(c.steps.map((s) => [s.key, s.label]));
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

function view(a: LeaveActor, r: LeaveRecord, c: Ctx): LeaveRequest {
  const waiting = r.status === 'waiting' ? nextStep(c.steps, r.signoffs, r.days) : null;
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

async function contextFor(call: LeaveCall, rows: readonly LeaveRecord[]): Promise<Ctx> {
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

/** The Desk's leave page: my requests and balance, what waits for me, and who I may file for. */
export async function leaveHome(call: LeaveCall): Promise<LeaveHomeReply> {
  const { tx, actor } = call;
  const today = await plantToday(tx, actor.tenantId, call.now);
  const settings = await leaveSettingsOf(tx, actor.tenantId);
  const year = leaveYearOf(today, settings.yearStartsMonth);
  const mineRows = actor.personId
    ? await leaveOfPerson(tx, actor.tenantId, actor.personId, year.from)
    : [];
  const filed = mayFileForOthers(actor)
    ? (await leaveFiledBy(tx, actor.tenantId, actor.loginId, year.from)).filter(
        (r) => r.personId !== actor.personId,
      )
    : [];
  const { steps } = await approvalStepsOf(tx, actor.tenantId, 'leave');
  const toSignRows = actor.shared
    ? []
    : (await waitingLeave(tx, actor.tenantId)).filter(
        (r) => whyNotSign(signerCheck(actor, r, steps)) === null,
      );
  const c = await contextFor(call, [...mineRows, ...filed, ...toSignRows]);
  const me = actor.personId ? await activePerson(tx, actor.tenantId, actor.personId) : undefined;
  const others = mayFileForOthers(actor) ? await activePeople(tx, actor.tenantId) : [];
  return {
    me: me ? { personId: me.id, name: me.name } : null,
    year,
    balance: leaveBalance(settings.types, mineRows, year),
    mine: [...mineRows, ...filed].map((r) => view(actor, r, c)),
    toSign: toSignRows.map((r) => view(actor, r, c)),
    canFileForOthers: mayFileForOthers(actor),
    people: others.map((p) => ({ id: p.id, name: p.name })),
    types: settings.types,
    steps,
  };
}

const PROBLEM_TEXT: Record<LeaveProblem, [string, string]> = {
  bad_dates: ['to', 'The last day must be on or after the first day'],
  too_long: ['to', 'One request can be at most 120 days; ask in two parts'],
  half_day_needs_one_day: [
    'halfDay',
    'A half day is one day: make the first and last day the same',
  ],
  unknown_type: ['typeCode', 'This leave type is not in Settings'],
  overlaps: ['from', 'These days overlap another leave request of this person'],
};

/** Who the request is for, once the asker may ask for them; a refusal otherwise. */
async function personToFileFor(
  call: LeaveCall,
  asked: string | undefined,
): Promise<Outcome<string>> {
  const { tx, actor } = call;
  if (actor.shared)
    return {
      refusal: refuse(403, 'forbidden', 'A shared phone cannot ask for leave: sign in as yourself'),
    };
  const personId = asked ?? actor.personId;
  if (!personId)
    return {
      refusal: refuse(422, 'validation', 'This login has no person to ask for', 'personId'),
    };
  if (personId !== actor.personId && !mayFileForOthers(actor))
    return {
      refusal: refuse(
        403,
        'forbidden',
        'Only a supervisor or above can ask for leave for someone else',
      ),
    };
  if (!(await activePerson(tx, actor.tenantId, personId)))
    return { refusal: refuse(404, 'not_found', 'No such person here', 'personId') };
  return { ok: personId };
}

function problemRefusal(problem: LeaveProblem): Refusal {
  const [field, text] = PROBLEM_TEXT[problem];
  return problem === 'overlaps'
    ? refuse(409, 'conflict', text, field)
    : refuse(422, 'validation', text, field);
}

/** Ask for leave, for oneself or (supervisors and up) for another person. */
/**
 * A supervisor who asks for a worker's leave has checked it: the first step is signed in their name when their role
 * may sign it (ADR 0431). Asking for oneself signs nothing, and later steps still need someone else.
 */
function signedByFiler(
  actor: LeaveActor,
  steps: ApprovalStep[],
  ask: { personId: string; days: number; now: Date },
): Signoff[] {
  const { personId, days, now } = ask;
  if (personId === actor.personId) return [];
  const check = {
    steps,
    signoffs: [],
    size: days,
    role: actor.role,
    loginId: actor.loginId,
    isOwner: false,
    shared: actor.shared,
  };
  if (whyNotSign(check) !== null) return [];
  return sign(check, { decision: 'approved', at: now.toISOString() });
}

export async function fileLeave(call: LeaveCall, body: LeaveFile): Promise<Outcome<LeaveRequest>> {
  const { tx, actor } = call;
  const who = await personToFileFor(call, body.personId);
  if (who.refusal) return { refusal: who.refusal };
  const personId = who.ok;
  const settings = await leaveSettingsOf(tx, actor.tenantId);
  const n = {
    typeCode: body.typeCode,
    from: body.from,
    to: body.to,
    halfDay: body.halfDay ?? false,
  };
  const existing = await liveLeaveBetween(tx, actor.tenantId, {
    from: n.from,
    to: n.to,
    personIds: [personId],
  });
  const problem = leaveProblem(n, settings, existing);
  if (problem) return { refusal: problemRefusal(problem) };
  const days = leaveDays(n.from, n.to, n.halfDay);
  const { steps } = await approvalStepsOf(tx, actor.tenantId, 'leave');
  const signoffs = signedByFiler(actor, steps, { personId, days, now: call.now });
  const id = await insertLeave(tx, actor.tenantId, {
    personId,
    ...n,
    days,
    reason: body.reason?.trim() || null,
    status: approvalStatus(steps, signoffs, days),
    signoffs,
    filedByLoginId: actor.loginId,
    filedForOther: personId !== actor.personId,
  });
  await audit.record(tx, {
    tenantId: actor.tenantId,
    loginId: actor.loginId,
    action: 'leave.file',
    entity: 'leave_request',
    entityId: id,
    before: null,
    after: { personId, ...n, days, signedSteps: signoffs.map((so) => so.step) },
  });
  const row = (await leaveById(tx, actor.tenantId, id))!;
  await tellNext(call, row, steps);
  return { ok: view(actor, row, await contextFor(call, [row])) };
}

const SIGN_TEXT: Record<SignRefusal, [number, string]> = {
  shared_login: [403, 'A shared phone cannot sign a request'],
  own_request: [403, 'Someone else signs your own request'],
  not_waiting: [409, 'This request is not waiting for a signature'],
  wrong_role: [403, 'Your role does not sign this step'],
  signed_already: [403, 'You signed an earlier step; the next one needs another person'],
};

/** Approve or refuse the waiting step. */
export async function signLeave(
  call: LeaveCall,
  id: string,
  body: LeaveSign,
): Promise<Outcome<LeaveRequest> | null> {
  const { tx, actor } = call;
  const row = await leaveById(tx, actor.tenantId, id, true);
  if (!row) return null;
  const { steps } = await approvalStepsOf(tx, actor.tenantId, 'leave');
  const check = signerCheck(actor, row, steps);
  const why = row.status === 'waiting' ? whyNotSign(check) : 'not_waiting';
  if (why) {
    // A login that could never see the request learns nothing about it.
    if (!maySeeReason(actor, row, steps) && !isOwner(actor, row)) return null;
    const [status, text] = SIGN_TEXT[why];
    return { refusal: refuse(status, status === 409 ? 'conflict' : 'forbidden', text) };
  }
  const signoffs = sign(check, {
    decision: body.decision,
    at: call.now.toISOString(),
    note: body.note ?? null,
  });
  const status = approvalStatus(steps, signoffs, row.days);
  await saveSignoffs(tx, actor.tenantId, id, { status, signoffs });
  await audit.record(tx, {
    tenantId: actor.tenantId,
    loginId: actor.loginId,
    action: `leave.${body.decision === 'approved' ? 'approve' : 'refuse'}`,
    entity: 'leave_request',
    entityId: id,
    before: { status: row.status },
    after: { status, step: signoffs.at(-1)!.step },
  });
  const after = (await leaveById(tx, actor.tenantId, id))!;
  if (status === 'waiting') await tellNext(call, after, steps);
  else
    await notify(tx, call.boss, {
      tenantId: actor.tenantId,
      to: [after.personId],
      kind: 'leave.decided',
      dedupeKey: `leave:${id}:${status}`,
      now: call.now,
    });
  return { ok: view(actor, after, await contextFor(call, [after])) };
}

/** Take a request back: while waiting, or once approved until its first day. */
export async function cancelLeaveRequest(
  call: LeaveCall,
  id: string,
): Promise<Outcome<LeaveRequest> | null> {
  const { tx, actor } = call;
  const row = await leaveById(tx, actor.tenantId, id, true);
  if (!row) return null;
  if (!isOwner(actor, row)) {
    const { steps } = await approvalStepsOf(tx, actor.tenantId, 'leave');
    if (!maySeeReason(actor, row, steps)) return null;
    return {
      refusal: refuse(
        403,
        'forbidden',
        'Only the person, or whoever asked for them, can take it back',
      ),
    };
  }
  const today = await plantToday(tx, actor.tenantId, call.now);
  if (!mayCancelLeave(row.status, row.from, today))
    return {
      refusal: refuse(
        409,
        'conflict',
        'This leave has started or was already decided; ask an approver',
      ),
    };
  await cancelLeave(tx, actor.tenantId, id, actor.loginId);
  await audit.record(tx, {
    tenantId: actor.tenantId,
    loginId: actor.loginId,
    action: 'leave.cancel',
    entity: 'leave_request',
    entityId: id,
    before: { status: row.status },
    after: { status: 'cancelled' },
  });
  const after = (await leaveById(tx, actor.tenantId, id))!;
  return { ok: view(actor, after, await contextFor(call, [after])) };
}

/** Push the people who may sign the waiting step, never the person the leave is for. */
async function tellNext(call: LeaveCall, row: LeaveRecord, steps: ApprovalStep[]): Promise<void> {
  const next = nextStep(steps, row.signoffs, row.days);
  if (!next || row.status !== 'waiting') return;
  const to = (await peopleInRoles(call.tx, call.actor.tenantId, next.roles)).filter(
    (p) => p !== row.personId,
  );
  await notify(call.tx, call.boss, {
    tenantId: call.actor.tenantId,
    to,
    kind: 'leave.waiting',
    dedupeKey: `leave:${row.id}:${next.key}`,
    now: call.now,
  });
}

/** Who is away between two days, with no reasons: the planner and PM pickers show it. */
export async function leaveTeam(
  call: LeaveCall,
  q: { from: string; to: string },
): Promise<LeaveTeamReply> {
  const rows = await liveLeaveBetween(call.tx, call.actor.tenantId, q);
  const c = await contextFor(call, rows);
  return {
    away: rows.map((r) => ({
      personId: r.personId,
      personName: c.names.get(r.personId) ?? '',
      from: r.from,
      to: r.to,
      halfDay: r.halfDay,
      typeLabel: c.settings.types.find((t) => t.code === r.typeCode)?.label ?? r.typeCode,
      status: r.status as 'waiting' | 'approved',
    })),
  };
}
