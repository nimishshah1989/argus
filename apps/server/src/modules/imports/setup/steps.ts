import type { PoolClient } from 'pg';
import { personCreateSchema, personPatchSchema, type SetupTemplateStep } from '@uptimo/shared';
import { fieldProblem, type AuthContext, type Refusal } from '../../../kernel/index.js';
import { listPersonAdmin } from '../../identity/index.js';
import { createPerson, patchPerson, type Outcome } from '../../people/index.js';
import { settingsWriter, type SettingsPath } from '../../plant/index.js';

type Values = Record<string, unknown>;
type Texts = Record<string, string>;

/** What one row of a file means for the plant: which row it is, what it already holds, what it would hold. */
export interface Resolved {
  /** What names the row to a person. */
  label: string;
  /** What makes two rows of one file the same row. */
  key: string;
  /** The body keys that name the row: an upload finds the row by them and never rewrites them. */
  names: readonly string[];
  existing?: Values;
  body: Values;
}

export interface StepRunner {
  /** Reads what the plant holds and returns how one row of the file resolves against it. */
  load(tx: PoolClient): Promise<(values: Texts) => Resolved | string>;
  count(tx: PoolClient): Promise<number>;
  create(tx: PoolClient, ctx: AuthContext, body: Values): Promise<Refusal>;
  update(tx: PoolClient, ctx: AuthContext, target: { id: string; patch: Values }): Promise<Refusal>;
  /** A body key that came from another column (`segmentId` from "Segment code"). */
  from?: Record<string, string>;
  /** Keys an upload never changes on a row that exists, with what to tell the person. */
  locked?: Record<string, string>;
}

const fold = (text: unknown): string =>
  String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
const byCode = (rows: Values[], field = 'code') =>
  new Map(rows.map((row) => [fold(row[field]), row]));
/** The values a row carries, without the columns that only point at another row. */
const without = (values: Texts, ...keys: string[]): Values =>
  Object.fromEntries(Object.entries(values).filter(([key]) => !keys.includes(key)));

function plantStep(
  path: SettingsPath,
  load: StepRunner['load'],
  extra: Pick<StepRunner, 'from' | 'locked'> = {},
): StepRunner {
  const writer = settingsWriter(path);
  return {
    load,
    count: async (tx) => (await writer.list(tx)).length,
    create: writer.create,
    update: writer.update,
    ...extra,
  };
}

const segments = plantStep('segments', async (tx) => {
  const existing = byCode(await settingsWriter('segments').list(tx));
  return (values) => ({
    label: values.code!,
    key: fold(values.code),
    names: ['code'],
    existing: existing.get(fold(values.code)),
    body: values,
  });
});

const FILL_SEGMENTS = 'Load the Segments file first.';

const groupsStep = plantStep(
  'groups',
  async (tx) => {
    const segments = byCode(await settingsWriter('segments').list(tx));
    const groups = await settingsWriter('groups').list(tx);
    return (values) => {
      const segment = segments.get(fold(values.segmentCode));
      if (!segment) return `Segment "${values.segmentCode}" is not set up yet. ${FILL_SEGMENTS}`;
      return {
        label: `${values.segmentCode} / ${values.code}`,
        key: `${segment.id}/${fold(values.code)}`,
        names: ['code', 'segmentId'],
        existing: groups.find(
          (g) => g.segmentId === segment.id && fold(g.code) === fold(values.code),
        ),
        body: { ...without(values, 'segmentCode'), segmentId: segment.id },
      };
    };
  },
  { from: { segmentId: 'segmentCode' } },
);

/** The segment and group a machine row names, as ids; a message when one of them is not set up. */
function machineLinks(
  values: Texts,
  segments: Map<string, Values>,
  groups: Values[],
): Values | string {
  const out: Values = {};
  const segment = values.segmentCode ? segments.get(fold(values.segmentCode)) : undefined;
  if (values.segmentCode && !segment)
    return `Segment "${values.segmentCode}" is not set up yet. ${FILL_SEGMENTS}`;
  if (segment) out.segmentId = segment.id;
  if (!values.groupCode) return out;
  const hits = groups.filter(
    (g) => fold(g.code) === fold(values.groupCode) && (!segment || g.segmentId === segment.id),
  );
  if (hits.length === 0)
    return `Group "${values.groupCode}" is not set up yet${segment ? ` in segment ${values.segmentCode}` : ''}. Load the Groups file first.`;
  if (hits.length > 1)
    return `Group code "${values.groupCode}" is used in more than one segment. Fill "Segment code" too.`;
  return { segmentId: hits[0]!.segmentId, groupId: hits[0]!.id };
}

const machines = plantStep(
  'machines',
  async (tx) => {
    const existing = byCode(await settingsWriter('machines').list(tx));
    const segments = byCode(await settingsWriter('segments').list(tx));
    const groups = await settingsWriter('groups').list(tx);
    return (values) => {
      const links = machineLinks(values, segments, groups);
      if (typeof links === 'string') return links;
      return {
        label: values.code!,
        key: fold(values.code),
        names: ['code'],
        existing: existing.get(fold(values.code)),
        body: { ...without(values, 'segmentCode', 'groupCode'), ...links },
      };
    };
  },
  {
    from: { segmentId: 'segmentCode', groupId: 'groupCode' },
    locked: {
      criticality:
        "The criticality of a machine that already exists is changed on the machine's own settings row, because it also updates open tickets.",
    },
  },
);

const shifts = plantStep('shifts', async (tx) => {
  const existing = byCode(await settingsWriter('shifts').list(tx));
  return (values) => ({
    label: values.code!,
    key: fold(values.code),
    names: ['code'],
    existing: existing.get(fold(values.code)),
    body: values,
  });
});

const pmPlans = plantStep(
  'settings/pm-plans',
  async (tx) => {
    const machineByCode = byCode(await settingsWriter('machines').list(tx));
    const plans = await settingsWriter('settings/pm-plans').list(tx);
    return (values) => {
      const machine = values.machineCode ? machineByCode.get(fold(values.machineCode)) : undefined;
      if (values.machineCode && !machine)
        return `Machine "${values.machineCode}" is not set up yet. Load the Machines file first.`;
      if (!machine && !values.category) return 'Fill "Machine code" or "Machine type".';
      const body = {
        ...without(values, 'machineCode'),
        ...(machine ? { machineId: machine.id } : {}),
      };
      const existing = machine
        ? plans.find((p) => p.machineId === machine.id && p.active === true)
        : plans.find(
            (p) =>
              !p.machineId &&
              p.active === true &&
              fold(p.category) === fold(values.category) &&
              fold(p.title) === fold(values.title),
          );
      return {
        label: `${values.machineCode ?? values.category}: ${values.title}`,
        key: machine ? `m/${machine.id}` : `c/${fold(values.category)}/${fold(values.title)}`,
        names: machine ? ['machineId'] : ['category', 'title'],
        existing,
        body,
      };
    };
  },
  { from: { machineId: 'machineCode' } },
);

const glossary = plantStep('settings/glossary', async (tx) => {
  const existing = byCode(await settingsWriter('settings/glossary').list(tx), 'source');
  return (values) => ({
    label: values.source!,
    key: fold(values.source),
    names: ['source'],
    existing: existing.get(fold(values.source)),
    body: values,
  });
});

/** A people-service outcome as the settings writers answer: a status and a body. */
const refusal = <T>(outcome: Outcome<T>): Refusal =>
  outcome.ok
    ? { status: outcome.status, body: outcome.value }
    : { status: outcome.status, body: outcome.error };

const people: StepRunner = {
  async load(tx) {
    const everyone = await listPersonAdmin(tx);
    const shiftCodes = byCode(await settingsWriter('shifts').list(tx));
    return (values) => {
      const same = everyone.filter((person) => fold(person.name) === fold(values.name));
      if (same.length > 1)
        return `${same.length} people here are already called "${values.name}". Change them one by one on the People page.`;
      if (values.defaultShift && !shiftCodes.has(fold(values.defaultShift)))
        return `Shift "${values.defaultShift}" is not set up yet. Load the Shifts file first.`;
      return {
        label: values.name!,
        key: fold(values.name),
        names: ['name'],
        existing: same[0] as Values | undefined,
        body: values,
      };
    };
  },
  count: async (tx) => (await listPersonAdmin(tx)).filter((person) => person.active).length,
  async create(tx, ctx, body) {
    const parsed = personCreateSchema.safeParse(body);
    if (!parsed.success) return fieldProblem(parsed.error);
    return refusal(await createPerson(tx, ctx, parsed.data));
  },
  async update(tx, ctx, { id, patch }) {
    const parsed = personPatchSchema.safeParse(patch);
    if (!parsed.success) return fieldProblem(parsed.error);
    return refusal(await patchPerson(tx, ctx, id, parsed.data));
  },
};

export const STEP_RUNNERS: Record<SetupTemplateStep, StepRunner> = {
  segments,
  groups: groupsStep,
  machines,
  shifts,
  people,
  'pm-plans': pmPlans,
  glossary,
};
