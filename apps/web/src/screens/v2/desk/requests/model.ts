import type { TFunction } from 'i18next';
import {
  leaveDays,
  nextStep,
  overAllowance,
  stepsFor,
  type LeaveRow,
} from '@uptimo/domain/approvals';
import type { ApprovalStep } from '@uptimo/shared/approval-steps';
import type { LeaveHomeReply, LeaveRequest } from '@uptimo/shared/leave';
import type { PillTone } from '../../../../ui/v2/key-pill.js';
import type { IconName } from '../../../../ui/v2/icons.js';
import { plantDay } from '../../../../ui/v2/format.js';
import { whoOf } from '../../approvals/requests-model.js';

/** The pure words and rules of the Desk's leave section (ADR 0431): what each row says, and the form's checks. */

export const STATUS_LOOK: Record<LeaveRequest['status'], { tone: PillTone; icon: IconName }> = {
  waiting: { tone: 'decide', icon: 'more' },
  approved: { tone: 'gain', icon: 'check' },
  refused: { tone: 'neutral', icon: 'close' },
  cancelled: { tone: 'neutral', icon: 'close' },
};

/** "Tue 02-Feb-2027 to Fri 05-Feb-2027"; a day never breaks at its dashes (non-breaking hyphens). */
export function datesText(t: TFunction, r: Pick<LeaveRequest, 'from' | 'to'>): string {
  return rawDates(t, r).replace(/-/g, '\u2011');
}

function rawDates(t: TFunction, r: Pick<LeaveRequest, 'from' | 'to'>): string {
  return r.from === r.to
    ? t('leave.dates.one', { day: plantDay(r.from, true) })
    : t('leave.dates.range', { from: plantDay(r.from, true), to: plantDay(r.to, true) });
}

/** "4 days" or "Half day", held on one line (a phone must not break "4" from "days"). */
export function daysText(t: TFunction, r: Pick<LeaveRequest, 'halfDay' | 'days'>): string {
  const text = r.halfDay ? t('leave.days.half') : t('leave.days', { count: r.days });
  return text.replace(/ /g, '\u00a0');
}

/** "a supervisor, then a head or the plant head": who signs a request of this size, in order. */
export function whoSigns(t: TFunction, steps: readonly ApprovalStep[], size: number): string {
  return stepsFor(steps, size)
    .map((s) => s.roles.map((r) => t(`leave.role.${r}`)).join(t('leave.or')))
    .join(t('leave.then'));
}

export interface LeaveFormValues {
  personId: string;
  typeCode: string;
  from: string;
  to: string;
  length: 'full' | 'half';
  reason: string;
}

export const formValues = (v: Record<string, string>): LeaveFormValues => ({
  personId: v.personId ?? '',
  typeCode: v.typeCode ?? '',
  from: v.from ?? '',
  to: v.to ?? '',
  length: v.length === 'half' ? 'half' : 'full',
  reason: v.reason ?? '',
});

/** What stops the form from sending, in words; null when it may send. */
export function formProblem(t: TFunction, v: LeaveFormValues): string | null {
  if (v.from && v.to && v.to < v.from) return t('leave.form.order');
  if (v.length === 'half' && v.from && v.to && v.from !== v.to) return t('leave.form.halfOneDay');
  return null;
}

/**
 * The line under the form: how many days and who signs, and a warning when the request goes over its yearly
 * allowance. Only the asker's own balance is known here, so the warning shows when asking for oneself.
 */
export function formNote(t: TFunction, home: LeaveHomeReply, v: LeaveFormValues): string | null {
  const problem = formProblem(t, v);
  if (problem) return problem;
  if (!v.from || !v.to) return null;
  const days = leaveDays(v.from, v.to, v.length === 'half');
  const line = t('leave.form.days', {
    days: v.length === 'half' ? t('leave.days.half') : t('leave.days', { count: days }),
    who: whoSigns(t, home.steps, days),
  });
  const own = !v.personId || v.personId === home.me?.personId;
  if (!own || !v.typeCode) return line;
  const rows: LeaveRow[] = home.mine
    .filter((r) => r.personId === home.me?.personId)
    .map((r) => ({ from: r.from, to: r.to, days: r.days, status: r.status, typeCode: r.typeCode }));
  const over = overAllowance(
    { typeCode: v.typeCode, from: v.from, to: v.to, halfDay: v.length === 'half' },
    { types: home.types, yearStartsMonth: Number(home.year.from.slice(5, 7)) },
    rows,
  );
  return over > 0 ? `${line} ${t('leave.form.over', { count: over })}` : line;
}

/**
 * "a supervisor", "a head, the plant head or an admin": who the request waits for now. Found by the first unsigned
 * step, never by its label: steps often share a label ("Approved by"), and the label would find the step just signed.
 */
export function waitsFor(
  t: TFunction,
  steps: readonly ApprovalStep[],
  r: Pick<LeaveRequest, 'signoffs' | 'days' | 'waitingOn'>,
): string | null {
  if (r.waitingOn === null) return null;
  const signed = r.signoffs.map((s) => ({ ...s, by_login: '' }));
  const step = nextStep(steps, signed, r.days);
  return step ? t(`requests.who.${whoOf(step.roles)}`) : r.waitingOn;
}

/** What the signer reads after Approve or Refuse: who has it now. */
export function signedNote(t: TFunction, r: LeaveRequest, steps: readonly ApprovalStep[]): string {
  if (r.status === 'refused') return t('requests.done.refused', { name: r.personName });
  if (r.status === 'approved') return t('requests.done.approved', { name: r.personName });
  const who = waitsFor(t, steps, r);
  return who ? t('requests.done.next', { who }) : t('requests.done.other');
}

/** A leave request as a row of "My requests". */
export function leaveRow(
  t: TFunction,
  r: LeaveRequest,
  steps: readonly ApprovalStep[],
): import('./kinds.js').RequestRow {
  // "Navya S approved · Tarak P approved": step labels are often alike, so the trail names people only.
  const signed = r.signoffs.map((s) =>
    t(s.note ? 'leave.signedWhy' : 'leave.signed', {
      name: s.byName,
      decision: t(`leave.decision.${s.decision}`),
      note: s.note,
    }),
  );
  if (r.filedByName) signed.unshift(t('leave.filedBy', { name: r.filedByName }));
  return {
    kind: 'leave',
    id: r.id,
    personName: r.personName,
    // "Earned leave · 4 days" on the title line, the dates alone below: nothing to break on a phone.
    title: `${r.typeLabel} · ${daysText(t, r)}`,
    detail: datesText(t, r),
    status: r.status,
    waitingOn: r.status === 'waiting' ? waitsFor(t, steps, r) : null,
    trail: signed.length ? signed.join(' · ') : null,
    note: r.reason,
    sortAt: r.createdAt,
    openTo: null,
    canSign: r.canSign,
    canCancel: r.canCancel,
  };
}

/** "Casual leave: 4 of 7 left · Without pay": the picker's line under Leave. */
export function balanceHint(t: TFunction, home: LeaveHomeReply): string | null {
  if (!home.me) return null;
  // A type with no allowance has nothing to count down, so only counted types show.
  const lines = home.balance
    .filter((b) => b.allowed !== null)
    .map((b) =>
      t(b.waiting > 0 ? 'leave.balance.waiting' : 'leave.balance.line', {
        type: b.label,
        left: b.left,
        allowed: b.allowed,
        waiting: b.waiting,
      }),
    );
  return lines.length ? lines.join(' · ') : null;
}
