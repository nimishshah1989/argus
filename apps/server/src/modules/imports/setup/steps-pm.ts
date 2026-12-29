import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { apiError, type PmChecklistItem } from '@uptimo/shared';
import type { AuthContext, Refusal } from '../../../kernel/index.js';
import { audit } from '../../ops/index.js';
import {
  plantToday,
  saveMachineTypeChange,
  setPlanLastDone,
  settingsWriter,
  typedPmPlans,
  type MachineTypedPlan,
} from '../../plant/index.js';
import { byCode, fold, without, type StepRunner, type Texts, type Values } from './step-kit.js';

/**
 * The PM files of company setup (ADR 0345): plans per machine for the full PM and every other PM type, and the points
 * of each checklist. A row that matches what is held is "same"; one that differs shows the columns it changes; nothing
 * is removed by a file, and an empty cell never erases a saved value. Both go through the writes the PM screens use.
 */

const refused = (status: number, message: string, field: string): Refusal => ({
  status,
  body: apiError('validation', message, field),
});

/** The file's "1.5" hours as the minutes a plan stores. */
const minutesOf = (hours: string | undefined): number | undefined =>
  hours === undefined ? undefined : Math.round(Number(hours) * 60);

const FULL = 'full pm';
const isFull = (pmType: string | undefined): boolean => !pmType || fold(pmType) === FULL;

/** A PM type row is about one machine's own row of that type: `typed:<plan id>`. */
const TYPED = 'typed:';

interface PmTypeRow {
  id: string;
  name: string;
  categories: string[];
  machineId: string | null;
  checklist: PmChecklistItem[];
}

/** The types that reach a machine: the company's for its category, and the ones made for it alone. */
const typesOf = (types: readonly PmTypeRow[], machine: Values): PmTypeRow[] =>
  types.filter(
    (type) =>
      type.machineId === machine.id ||
      type.categories.some((c) => fold(c) === fold(machine.category)),
  );

function typedRow(
  values: Texts,
  machine: Values | undefined,
  types: readonly PmTypeRow[],
  plans: readonly MachineTypedPlan[],
) {
  if (!machine) return 'A PM type row names one machine: fill "Machine code".';
  const type = typesOf(types, machine).find((t) => fold(t.name) === fold(values.pmType));
  if (!type) {
    const known = types.some((t) => fold(t.name) === fold(values.pmType));
    return known
      ? `PM type "${values.pmType}" is not set for machine type "${String(machine.category ?? '')}". Add it to the type on PM setup first.`
      : `There is no PM type called "${values.pmType}". Add it on PM setup first.`;
  }
  const plan = plans.find((p) => p.machineId === machine.id && p.type.id === type.id);
  if (!plan)
    return `${String(machine.code)} has no "${type.name}" yet. Open PM setup once to give it one.`;
  const body: Values = { ref: `${TYPED}${plan.id}` };
  if (values.intervalDays !== undefined) body.intervalDays = values.intervalDays;
  const minutes = minutesOf(values.hours);
  if (minutes !== undefined) body.standardMinutes = minutes;
  if (values.lastDoneOn !== undefined) body.lastDoneOn = values.lastDoneOn;
  return {
    label: `${String(machine.code)}: ${type.name}`,
    key: `t/${plan.id}`,
    names: ['ref'],
    existing: {
      id: `${TYPED}${plan.id}`,
      intervalDays: plan.intervalDays ?? '',
      standardMinutes: plan.standardMinutes ?? '',
      lastDoneOn: plan.lastDoneOn ?? '',
    },
    body,
  };
}

/** The full PM plan a row names: the machine's own, or the machine type's shared one (by name, when one is given). */
function heldFullPlan(values: Texts, machine: Values | undefined, plans: readonly Values[]) {
  if (machine) return plans.find((p) => p.machineId === machine.id && p.active === true);
  return plans.find(
    (p) =>
      !p.machineId &&
      p.active === true &&
      fold(p.category) === fold(values.category) &&
      (!values.title || fold(p.title) === fold(values.title)),
  );
}

function fullBody(values: Texts, machine: Values | undefined, existing: Values | undefined) {
  const body: Values = without(values, 'machineCode', 'pmType', 'hours');
  if (machine) body.machineId = machine.id;
  const minutes = minutesOf(values.hours);
  if (minutes !== undefined) body.standardMinutes = minutes;
  // The name is only given to a new plan: an empty cell keeps the one a plan already has.
  if (!existing && !values.title) body.title = machine ? 'Full PM' : `${values.category} PM`;
  return body;
}

function fullRow(values: Texts, machine: Values | undefined, plans: readonly Values[]) {
  if (!machine && !values.category) return 'Fill "Machine code" or "Machine type".';
  const existing = heldFullPlan(values, machine, plans);
  if (!existing && !values.intervalDays) return 'A new plan needs "Every (days)".';
  const body = fullBody(values, machine, existing);
  const title = String(values.title ?? existing?.title ?? body.title);
  return {
    label: `${values.machineCode ?? values.category}: ${title}`,
    key: machine ? `m/${String(machine.id)}` : `c/${fold(values.category)}/${fold(title)}`,
    names: machine ? ['machineId'] : ['category', 'title'],
    existing,
    body,
  };
}

/** Why a PM type row's values cannot be saved; null when they can. */
async function typedProblem(tx: PoolClient, ctx: AuthContext, patch: Values) {
  const day = patch.lastDoneOn as string | undefined;
  if (day && day > (await plantToday(tx, ctx.tenantId)))
    return refused(422, 'The last done date cannot be in the future', 'lastDoneOn');
  const days = patch.intervalDays === undefined ? undefined : Number(patch.intervalDays);
  if (days !== undefined && !(Number.isInteger(days) && days >= 1 && days <= 3650))
    return refused(422, '"Every (days)" must be a whole number from 1 to 3650', 'intervalDays');
  const minutes = patch.standardMinutes as number | undefined;
  if (minutes !== undefined && !(minutes >= 1 && minutes <= 10_080))
    return refused(422, '"Hours" must be more than 0 and at most a week', 'standardMinutes');
  return null;
}

const figures = (plan: MachineTypedPlan) => ({
  type: plan.type.name,
  intervalDays: plan.intervalDays,
  standardMinutes: plan.standardMinutes,
  lastDoneOn: plan.lastDoneOn,
});

async function updateTyped(
  tx: PoolClient,
  ctx: AuthContext,
  planId: string,
  patch: Values,
): Promise<Refusal> {
  const problem = await typedProblem(tx, ctx, patch);
  if (problem) return problem;
  const [before] = (await typedPmPlans(tx, ctx.tenantId)).filter((p) => p.id === planId);
  await saveMachineTypeChange(tx, planId, {
    intervalDays: patch.intervalDays === undefined ? undefined : Number(patch.intervalDays),
    standardMinutes: patch.standardMinutes as number | undefined,
  });
  if (patch.lastDoneOn !== undefined) await setPlanLastDone(tx, planId, patch.lastDoneOn as string);
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'machine.pm_type',
    entity: 'machine',
    entityId: before?.machineId ?? null,
    before: before ? figures(before) : null,
    after: { ...patch, via: 'setup' },
  });
  return { status: 200, body: { id: planId } };
}

const planWriter = settingsWriter('settings/pm-plans');
const typeWriter = settingsWriter('settings/pm-types');

export const pmPlans: StepRunner = {
  async load(tx, ctx) {
    const machines = await settingsWriter('machines').list(tx);
    const machineByCode = byCode(machines);
    const plans = await planWriter.list(tx);
    const types = (await typeWriter.list(tx)) as unknown as PmTypeRow[];
    const ids = machines.map((m) => m.id as string);
    const typed = ids.length ? await typedPmPlans(tx, ctx.tenantId, ids) : [];
    return (values) => {
      const machine = values.machineCode ? machineByCode.get(fold(values.machineCode)) : undefined;
      if (values.machineCode && !machine)
        return `Machine "${values.machineCode}" is not set up yet. Load the Machines file first.`;
      if (values.hours !== undefined && !(Number(values.hours) > 0))
        return '"Hours" must be more than 0.';
      return isFull(values.pmType)
        ? fullRow(values, machine, plans)
        : typedRow(values, machine, types, typed);
    };
  },
  count: async (tx) => (await planWriter.list(tx)).length,
  create: planWriter.create,
  update: (tx, ctx, { id, patch }) =>
    id.startsWith(TYPED)
      ? updateTyped(tx, ctx, id.slice(TYPED.length), patch)
      : planWriter.update(tx, ctx, { id, patch }),
  from: { machineId: 'machineCode', standardMinutes: 'hours' },
};

/* ------------------------------------------------------------------------------------------------------------ */
/* Checklists: one row of the file is one point of the list of a machine type's full PM, or of a PM type.          */

/** The list a point goes on: a machine type's shared full PM plan, or a PM type. */
type ListRef = `plan:${string}` | `type:${string}`;

async function listOf(tx: PoolClient, ref: ListRef): Promise<PmChecklistItem[] | null> {
  const [kind, id] = ref.split(':') as ['plan' | 'type', string];
  const rows = await (kind === 'plan' ? planWriter : typeWriter).list(tx);
  const row = rows.find((r) => r.id === id);
  return row ? ((row.checklist as PmChecklistItem[] | null) ?? []) : null;
}

function writeList(tx: PoolClient, ctx: AuthContext, ref: ListRef, checklist: PmChecklistItem[]) {
  const [kind, id] = ref.split(':') as ['plan' | 'type', string];
  return (kind === 'plan' ? planWriter : typeWriter).update(tx, ctx, {
    id,
    patch: { checklist },
  });
}

/** What the file says about a point, as the columns of the template (the patch compares these). */
const POINT_KEYS = ['section', 'mandatory', 'unit', 'min', 'max'] as const;

/** A saved point as the file's columns read it. */
function asColumns(item: PmChecklistItem): Values {
  const reading = item.kind === 'reading' ? item : null;
  return {
    section: item.section ?? '',
    mandatory: item.mandatory ? 'true' : 'false',
    unit: reading?.unit ?? '',
    min: reading?.min ?? '',
    max: reading?.max ?? '',
  };
}

/** The point with the file's values laid over it; an empty cell keeps what the point had. */
function pointOf(p: { base: Values; fields: Values; label: string; id: string; n: number }) {
  const { label, id, n } = p;
  const merged = { ...p.base, ...p.fields };
  const num = (v: unknown) => (v === '' || v === undefined ? undefined : Number(v));
  const common = {
    id,
    point: n,
    label,
    ...(merged.mandatory === 'true' ? { mandatory: true } : {}),
    ...(merged.section ? { section: String(merged.section) } : {}),
  };
  if (!merged.unit) return { kind: 'tick' as const, ...common };
  return {
    kind: 'reading' as const,
    ...common,
    metric: 'value',
    unit: merged.unit as never,
    ...(num(merged.min) === undefined ? {} : { min: num(merged.min) }),
    ...(num(merged.max) === undefined ? {} : { max: num(merged.max) }),
  } as PmChecklistItem;
}

function readingProblem(values: Texts, out: Values): string | null {
  const { min, max } = out as { min?: number; max?: number };
  if ((min !== undefined || max !== undefined) && !values.unit)
    return 'A point with "Min" or "Max" is a reading: fill "Unit" too.';
  if (min !== undefined && max !== undefined && min > max) return '"Min" cannot be above "Max".';
  if (values.unit && (values.point ?? '').length > 120)
    return 'A reading\'s "Point" can be 120 letters at most.';
  return null;
}

function pointFields(values: Texts): Values | string {
  const out: Values = {};
  for (const key of POINT_KEYS) if (values[key] !== undefined) out[key] = values[key];
  for (const key of ['min', 'max'] as const)
    if (out[key] !== undefined) out[key] = Number(out[key]);
  return readingProblem(values, out) ?? out;
}

/** The list a row is for, or why there is none. */
function targetOf(
  values: Texts,
  kinds: ReadonlySet<string>,
  plans: readonly Values[],
  types: readonly PmTypeRow[],
): { ref: ListRef; name: string; list: PmChecklistItem[] } | string {
  if (!kinds.has(fold(values.category)))
    return `No machine has the type "${values.category}". Check the spelling against the machines list.`;
  if (isFull(values.pmType)) {
    const plan = plans.find(
      (p) => !p.machineId && p.active === true && fold(p.category) === fold(values.category),
    );
    if (!plan)
      return `"${values.category}" has no shared full PM yet. Load a PM plans row with Machine type "${values.category}" and no machine code first.`;
    return {
      ref: `plan:${String(plan.id)}`,
      name: 'Full PM',
      list: (plan.checklist as PmChecklistItem[]) ?? [],
    };
  }
  const type = types.find(
    (t) =>
      fold(t.name) === fold(values.pmType) &&
      t.categories.some((c) => fold(c) === fold(values.category)),
  );
  if (!type)
    return types.some((t) => fold(t.name) === fold(values.pmType))
      ? `PM type "${values.pmType}" is not set for "${values.category}". Add it to the type on PM setup first.`
      : `There is no PM type called "${values.pmType}". Add it on PM setup first.`;
  return { ref: `type:${type.id}`, name: type.name, list: type.checklist ?? [] };
}

export const pmChecklists: StepRunner = {
  async load(tx) {
    const machines = await settingsWriter('machines').list(tx);
    const kinds = new Set(machines.map((m) => fold(m.category)).filter(Boolean));
    const plans = await planWriter.list(tx);
    const types = (await typeWriter.list(tx)) as unknown as PmTypeRow[];
    return (values) => {
      const target = targetOf(values, kinds, plans, types);
      if (typeof target === 'string') return target;
      const fields = pointFields(values);
      if (typeof fields === 'string') return fields;
      const held = target.list.find((item) => fold(item.label) === fold(values.point));
      return {
        label: `${values.category} · ${target.name}: ${values.point}`,
        key: `${target.ref}/${fold(values.point)}`,
        names: ['ref', 'point'],
        existing: held ? { id: `${target.ref}#${held.id}`, ...asColumns(held) } : undefined,
        body: { ref: target.ref, point: values.point, ...fields },
      };
    };
  },
  count: async (tx) => {
    const lists = [...(await planWriter.list(tx)), ...(await typeWriter.list(tx))];
    return lists.reduce((n, row) => n + ((row.checklist as unknown[] | null)?.length ?? 0), 0);
  },
  /** A new point goes at the end of its list, read again, so the rows before it in the file are kept. */
  async create(tx, ctx, body) {
    const ref = body.ref as ListRef;
    const list = await listOf(tx, ref);
    if (!list) return refused(404, 'That checklist is gone', 'pmType');
    const fields = without(body as Texts, 'ref', 'point');
    const n = list.reduce((top, item) => Math.max(top, item.point), 0) + 1;
    const item = pointOf({ base: {}, fields, label: String(body.point), id: randomUUID(), n });
    return writeList(tx, ctx, ref, [...list, item]);
  },
  /** A point already on the list keeps its place and number; only the columns the file filled change. */
  async update(tx, ctx, { id, patch }) {
    const [ref, pointId] = id.split('#') as [ListRef, string];
    const list = await listOf(tx, ref);
    const held = list?.find((item) => item.id === pointId);
    if (!list || !held) return refused(404, 'That checklist point is gone', 'point');
    const item = pointOf({
      base: asColumns(held),
      fields: patch,
      label: held.label ?? '',
      id: held.id,
      n: held.point,
    });
    return writeList(
      tx,
      ctx,
      ref,
      list.map((one) => (one.id === pointId ? item : one)),
    );
  },
};
