import {
  approvalStatus,
  leaveBalance,
  leaveDays,
  leaveProblem,
  leaveYearOf,
  mayCancelLeave,
  waitingStep,
  sign,
  whyNotSign,
  type LeaveProblem,
  type SignRefusal,
} from '@uptimo/domain/approvals';
import type { ApprovalStep, Signoff } from '@uptimo/shared/approval-steps';
import type {
  LeaveFile,
  LeaveHomeReply,
  LeaveRequest,
  LeaveSign,
  LeaveTeamReply,
} from '@uptimo/shared/leave';
import { refuse, type Refusal } from '../../kernel/index.js';
import { activePeople, activePerson, peopleInRoles, personsOfLogins } from '../identity/index.js';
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
  lockPersonLeave,
  saveSignoffs,
  waitingLeave,
  type LeaveRecord,
} from './repo.js';

/** Who is asking (ADR 0431). */
import {
  contextFor,
  mayFileForOthers,
  signerCheck,
  view,
  isOwner,
  maySeeReason,
  type LeaveActor,
  type LeaveCall,
  type Outcome,
} from './view.js';

export { mayFileForOthers, type LeaveActor, type LeaveCall, type Outcome } from './view.js';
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
  await lockPersonLeave(tx, actor.tenantId, personId);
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
  // A supervisor's signature can settle a short request at once: the person hears, as after any last signature.
  if (row.status === 'approved' && row.personId !== actor.personId)
    await notify(tx, call.boss, {
      tenantId: actor.tenantId,
      to: [row.personId],
      kind: 'leave.decided',
      dedupeKey: `leave:${id}:approved`,
      now: call.now,
    });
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
/** The person reads why: a refusal carries a reason. */
function refusedWithoutReason(body: LeaveSign): Refusal | null {
  return body.decision === 'refused' && !body.note?.trim()
    ? refuse(422, 'validation', 'Say why the request is refused', 'note')
    : null;
}

export async function signLeave(
  call: LeaveCall,
  id: string,
  body: LeaveSign,
): Promise<Outcome<LeaveRequest> | null> {
  const { tx, actor } = call;
  const noReason = refusedWithoutReason(body);
  if (noReason) return { refusal: noReason };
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
  const next = row.status === 'waiting' ? waitingStep(steps, row.signoffs, row.days) : null;
  if (!next) return;
  // Never the person it is for, nor whoever filed or signed it: they may not sign this step.
  const done = await personsOfLogins(call.tx, [
    ...(row.filedByLoginId ? [row.filedByLoginId] : []),
    ...row.signoffs.map((s) => s.by_login),
  ]);
  const to = (await peopleInRoles(call.tx, call.actor.tenantId, next.roles)).filter(
    (p) => p !== row.personId && p !== call.actor.personId && !done.has(p),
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
