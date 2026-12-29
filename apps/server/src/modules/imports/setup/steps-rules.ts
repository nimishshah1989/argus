import type { PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import {
  PROFILE_FIELDS,
  PROFILE_KEYS,
  SETUP_FIGURE_NAMES,
  SETUP_LADDER_ROLES,
  SETUP_LADDER_TRIGGERS,
  SETUP_SEVERITIES,
  type ProfileKey,
} from '@uptimo/shared';
import { refuse, type AuthContext } from '../../../kernel/index.js';
import { ladderResource, loadSlaPolicies, saveSlaPolicy } from '../../accountability/index.js';
import { profileResource } from '../../analytics/index.js';
import { listPersonAdmin } from '../../identity/index.js';
import { resourceWriter } from '../../plant/index.js';
import { fold, type StepRunner, type Values } from './step-kit.js';

/**
 * The setup files for the plant's rules (ADR 0356): the escalation ladder, the SLA limits and the figures and
 * targets. Each downloads filled with what the plant runs now (`filled`), and every row goes through the same
 * writer as its page.
 */

const word = <T extends string>(words: Record<string, T>) => {
  const by = new Map(Object.entries(words).map(([w, value]) => [fold(w), value]));
  const back = new Map(Object.entries(words).map(([w, value]) => [value as string, w]));
  return {
    of: (text: unknown) => by.get(fold(text)),
    name: (value: unknown) => back.get(String(value)) ?? '',
  };
};
const TRIGGER = word(SETUP_LADDER_TRIGGERS);
const ROLE = word(SETUP_LADDER_ROLES);
const LEVEL = word({ L1: 'L1', L2: 'L2', L3: 'L3', L4: 'L4', Vendor: 'vendor' });
const severityOf = (text: unknown) =>
  SETUP_SEVERITIES.find(
    (s) =>
      s ===
      String(text ?? '')
        .trim()
        .toUpperCase(),
  );
const yesNo = (value: unknown) => (value ? 'Yes' : 'No');
const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));

/** Every write that runs a timer needs the job queue; the setup routes hand it over once, at start. */
let jobs: PgBoss | undefined;
export function useJobs(boss: PgBoss | undefined): void {
  jobs = boss;
}

const ladder = resourceWriter(ladderResource);
async function ladderRules(tx: PoolClient, ctx: AuthContext): Promise<Values[]> {
  await ladderResource.prepare?.(tx, ctx);
  return ladder.list(tx);
}
const ruleKey = (r: Values) =>
  [r.trigger, r.severityMin, r.level, r.notifyRole ?? '', r.notifyPersonId ?? ''].join('/');

/** Whom a rung tells: a role or one named person, never both and never neither. */
function whoOf(
  values: Record<string, string>,
  people: readonly { id: string; name: string }[],
): { notifyRole: string | null; notifyPersonId: string | null } | string {
  const role = values.notifyRole ? ROLE.of(values.notifyRole) : undefined;
  if (values.notifyRole && !role)
    return `Tell role must be one of: ${Object.keys(SETUP_LADDER_ROLES).join(', ')}.`;
  const person = values.person
    ? people.find((p) => fold(p.name) === fold(values.person))
    : undefined;
  if (values.person && !person) return `"${values.person}" is not on the People list.`;
  if (!role === !person) return 'Fill Tell role or Tell person, one of the two.';
  return { notifyRole: role ?? null, notifyPersonId: person?.id ?? null };
}

/** One rung per row, found again by what it watches, its level and whom it tells; a file changes only its times. */
export const escalationLadder: StepRunner = {
  async load(tx, ctx) {
    const rules = await ladderRules(tx, ctx);
    const people = (await listPersonAdmin(tx)).filter((p) => p.active);
    return (values) => {
      const trigger = TRIGGER.of(values.trigger);
      if (!trigger) return `When must be one of: ${Object.keys(SETUP_LADDER_TRIGGERS).join(', ')}.`;
      const severityMin = severityOf(values.severityMin);
      if (!severityMin) return 'From severity must be S1, S2, S3 or S4.';
      const level = LEVEL.of(values.level);
      if (!level) return 'Level must be L1, L2, L3, L4 or Vendor.';
      const who = whoOf(values, people);
      if (typeof who === 'string') return who;
      const { person: _name, ...rest } = values;
      const body: Values = {
        ...rest,
        trigger,
        severityMin,
        level,
        ...who,
        channel: 'push',
        active: true,
      };
      return {
        label: `${values.trigger} ${severityMin} ${values.level}`,
        key: ruleKey(body),
        names: ['trigger', 'severityMin', 'level', 'notifyRole', 'notifyPersonId', 'channel'],
        existing: rules.find((r) => ruleKey(r) === ruleKey(body)),
        body,
      };
    };
  },
  count: async (tx) => (await ladder.list(tx)).filter((r) => r.active).length,
  create: ladder.create,
  update: ladder.update,
  from: { notifyPersonId: 'person' },
  async filled(tx, ctx) {
    const people = new Map((await listPersonAdmin(tx)).map((p) => [p.id, p.name]));
    return (await ladderRules(tx, ctx))
      .filter((r) => r.active)
      .map((r) => ({
        trigger: TRIGGER.name(r.trigger),
        severityMin: text(r.severityMin),
        level: LEVEL.name(r.level),
        notifyRole: ROLE.name(r.notifyRole),
        person: people.get(String(r.notifyPersonId)) ?? '',
        delayMinutes: text(r.delayMinutes),
        repeatMinutes: text(r.repeatMinutes),
        repeatCap: text(r.repeatCap),
      }));
  },
};

const whole = (value: unknown) => /^[1-9]\d*$/.test(String(value ?? '')) && Number(value) <= 10_080;

async function saveSeverity(tx: PoolClient, ctx: AuthContext, severity: string, patch: Values) {
  const now = (await loadSlaPolicies(tx)).find((p) => p.severity === severity);
  const ack = patch.ackMinutes ?? now?.ackMinutes;
  const restore = patch.restoreMinutes ?? now?.restoreMinutes;
  if (!whole(ack))
    return refuse(422, 'validation', 'Acknowledge within must be whole minutes, at least 1');
  if (!whole(restore))
    return refuse(422, 'validation', 'Running again within must be whole minutes, at least 1');
  const hours =
    patch.businessHoursOnly === undefined
      ? (now?.businessHoursOnly ?? false)
      : patch.businessHoursOnly === 'true';
  return saveSlaPolicy(
    tx,
    ctx,
    {
      severity: severity as (typeof SETUP_SEVERITIES)[number],
      ackMinutes: Number(ack),
      restoreMinutes: Number(restore),
      businessHoursOnly: hours,
    },
    jobs,
  );
}

/** One row per severity, found again by it; a severity the file leaves out keeps what it had. */
export const sla: StepRunner = {
  async load(tx) {
    const policies = await loadSlaPolicies(tx);
    return (values) => {
      const severity = severityOf(values.severity);
      if (!severity) return 'Severity must be S1, S2, S3 or S4.';
      const now = policies.find((p) => p.severity === severity);
      return {
        label: severity,
        key: severity,
        names: ['severity'],
        existing: now && {
          id: severity,
          severity,
          ackMinutes: now.ackMinutes,
          restoreMinutes: now.restoreMinutes,
          businessHoursOnly: String(now.businessHoursOnly),
        },
        body: { ...values, severity },
      };
    };
  },
  count: async (tx) => (await loadSlaPolicies(tx)).length,
  create: (tx, ctx, body) => saveSeverity(tx, ctx, String(body.severity), body),
  update: (tx, ctx, { id, patch }) => saveSeverity(tx, ctx, id, patch),
  async filled(tx) {
    return (await loadSlaPolicies(tx)).map((p) => ({
      severity: p.severity,
      ackMinutes: String(p.ackMinutes),
      restoreMinutes: String(p.restoreMinutes),
      businessHoursOnly: yesNo(p.businessHoursOnly),
    }));
  },
};

const profile = resourceWriter(profileResource);
async function profileRow(tx: PoolClient, ctx: AuthContext): Promise<Values> {
  await profileResource.prepare?.(tx, ctx);
  return (await profile.list(tx))[0]!;
}
const FIGURE = new Map(Object.entries(SETUP_FIGURE_NAMES).map(([name, key]) => [fold(name), key]));

/** One row per number; every row is there already, so a file only changes the values that differ. */
export const figures: StepRunner = {
  async load(tx, ctx) {
    const row = await profileRow(tx, ctx);
    return (values) => {
      const key = FIGURE.get(fold(values.setting));
      if (!key) return `"${values.setting}" is not a figure on the Figures and targets page.`;
      return {
        label: PROFILE_FIELDS[key].label,
        key,
        names: ['setting'],
        existing: { id: key, setting: values.setting, value: text(row[key]) },
        body: values,
      };
    };
  },
  // Every figure, once the plant has its own row of them (a new plant has none until a page or a file opens it).
  count: async (tx) => ((await profile.list(tx)).length ? PROFILE_KEYS.length : 0),
  create: async () => refuse(409, 'conflict', 'Every figure is there already; change its value'),
  async update(tx, ctx, { id, patch }) {
    const row = await profileRow(tx, ctx);
    const value = Number(patch.value);
    if (!Number.isFinite(value)) return refuse(422, 'validation', 'Value must be a number');
    return profile.update(tx, ctx, { id: String(row.id), patch: { [id as ProfileKey]: value } });
  },
  async filled(tx, ctx) {
    const row = await profileRow(tx, ctx);
    return PROFILE_KEYS.map((key) => ({
      setting: PROFILE_FIELDS[key].label,
      value: text(row[key]),
    }));
  },
};
