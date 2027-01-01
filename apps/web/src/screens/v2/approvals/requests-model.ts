import {
  APPROVAL_STEPS_SETTING,
  DEFAULT_APPROVAL_STEPS,
  approvalStepsSchema,
  approvalStepsSettingSchema,
  type ApprovalStep,
  type ApprovalStepsSetting,
  type ApproverRole,
  type RequestKind,
} from '@uptimo/shared/approval-steps';
import {
  DEFAULT_LEAVE_SETTINGS,
  LEAVE_SETTINGS_KEY,
  leaveSettingsSchema,
  type LeaveSettings,
  type LeaveType,
} from '@uptimo/shared/leave';

/**
 * Settings › Approvals, the request part (ADR 0430): who signs leave and travel, step by step, and the company's
 * leave types. Pure: the page reads the settings list, edits drafts, and writes what `stepsOf` / `typesOf` give back.
 */

/** Who may sign a step, as the four choices the page offers; each holds the roles above it too. */
export const WHO = {
  supervisor: ['supervisor'],
  head: ['head', 'plant_head', 'admin'],
  plant_head: ['plant_head', 'admin'],
  admin: ['admin'],
} as const satisfies Record<string, readonly ApproverRole[]>;
export type Who = keyof typeof WHO;
export const WHO_KEYS = Object.keys(WHO) as Who[];

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/** The choice a stored step shows as: its exact set, else the lowest role it names. */
export function whoOf(roles: readonly ApproverRole[]): Who {
  const exact = WHO_KEYS.find((key) => sameSet(WHO[key], roles));
  if (exact) return exact;
  return WHO_KEYS.find((key) => roles.includes(key)) ?? 'head';
}

export interface StepDraft {
  key: string;
  label: string;
  who: Who;
  /** Days for leave, rupees for travel; empty applies the step to every request. */
  over: string;
}

export interface TypeDraft {
  code: string;
  label: string;
  /** Empty keeps no limit. */
  days: string;
}

export interface RequestSettings {
  /** A kind the company never set is null: it runs on the built-in step. */
  steps: Record<RequestKind, ApprovalStep[] | null>;
  stored: ApprovalStepsSetting;
  leave: LeaveSettings;
}

/** What the settings list holds, read with the shared schemas; anything unreadable is the default. */
export function readRequestSettings(
  rows: readonly { key: string; value: unknown }[],
): RequestSettings {
  const valueOf = (key: string) => rows.find((row) => row.key === key)?.value;
  const steps = approvalStepsSettingSchema.safeParse(valueOf(APPROVAL_STEPS_SETTING) ?? {});
  const leave = leaveSettingsSchema.safeParse(valueOf(LEAVE_SETTINGS_KEY));
  const stored = steps.success ? steps.data : {};
  return {
    steps: { leave: stored.leave ?? null, travel: stored.travel ?? null },
    stored,
    leave: leave.success ? leave.data : DEFAULT_LEAVE_SETTINGS,
  };
}

export const stepDrafts = (steps: readonly ApprovalStep[] | null): StepDraft[] =>
  (steps ?? DEFAULT_APPROVAL_STEPS).map((s) => ({
    key: s.key,
    label: s.label,
    who: whoOf(s.roles),
    over: s.over === undefined ? '' : String(s.over),
  }));

/** A key no other step of the list holds. */
export function newStepKey(drafts: readonly StepDraft[]): string {
  let n = drafts.length + 1;
  while (drafts.some((d) => d.key === `step_${n}`)) n += 1;
  return `step_${n}`;
}

const amount = (text: string): number | undefined | null => {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** The steps to store, or null while a step lacks a name or holds a number that is not one. */
export function stepsOf(drafts: readonly StepDraft[]): ApprovalStep[] | null {
  const steps: ApprovalStep[] = [];
  for (const d of drafts) {
    const over = amount(d.over);
    if (over === null) return null;
    steps.push({
      key: d.key,
      label: d.label.trim(),
      roles: [...WHO[d.who]],
      ...(over === undefined ? {} : { over }),
    });
  }
  return approvalStepsSchema.safeParse(steps).success ? steps : null;
}

/** The whole setting with one kind's steps changed; null puts that kind back on the built-in step. */
export function withSteps(
  stored: ApprovalStepsSetting,
  kind: RequestKind,
  steps: ApprovalStep[] | null,
): ApprovalStepsSetting {
  const next: ApprovalStepsSetting = { ...stored };
  if (steps) next[kind] = steps;
  else delete next[kind];
  return next;
}

export const typeDrafts = (types: readonly LeaveType[]): TypeDraft[] =>
  types.map((t) => ({
    code: t.code,
    label: t.label,
    days: t.daysPerYear === null ? '' : String(t.daysPerYear),
  }));

/** A code for a new type from its name ("Sick leave" → sick_leave), unique among the others. */
export function codeFor(label: string, taken: readonly string[]): string {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^[^a-z]+|_+$/g, '')
      .slice(0, 20) || 'leave';
  let code = base;
  for (let n = 2; taken.includes(code); n += 1) code = `${base}_${n}`;
  return code;
}

/** The leave setting to store, or null while a type lacks a name or holds days that are not a number. */
export function typesOf(
  drafts: readonly TypeDraft[],
  yearStartsMonth: number,
): LeaveSettings | null {
  const types: LeaveType[] = [];
  const kept = drafts.map((d) => d.code).filter(Boolean);
  for (const d of drafts) {
    const days = amount(d.days);
    if (days === null) return null;
    const taken = [...kept, ...types.map((t) => t.code)];
    const code = d.code || codeFor(d.label, taken);
    types.push({ code, label: d.label.trim(), daysPerYear: days ?? null });
  }
  const value = { types, yearStartsMonth };
  return leaveSettingsSchema.safeParse(value).success ? value : null;
}
