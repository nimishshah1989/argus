import {
  LIST_NAMES,
  ROSTER_LEVELS,
  SERVICE_TYPE_KIND_CHOICES,
  SETUP_LIST_NAMES,
  type AssetKind,
  type ListName,
} from '@uptimo/shared';
import { rosterResource } from '../../accountability/index.js';
import { listPersonAdmin } from '../../identity/index.js';
import {
  countListItems,
  ensureServiceTypeDefaults,
  listOfItem,
  resourceWriter,
  settingsWriter,
} from '../../plant/index.js';
import { byCode, fold, plantStep, without, type StepRunner, type Values } from './step-kit.js';

/**
 * The setup files for the lists a new company otherwise types in one by one: Settings > Lists in one file, the PM
 * types, and the service types the services file names. Each row goes through the same writer as the screen's form.
 */

const LIST_BY_WORD = new Map(
  Object.entries(SETUP_LIST_NAMES).map(([word, list]) => [fold(word), list as ListName]),
);
const listWriter = (list: ListName) => settingsWriter(`settings/lists/${list}`);

/** One row per entry; the List column picks the list, and an entry is found again by its list and code. */
export const lists: StepRunner = {
  async load(tx) {
    const held = new Map<ListName, Values[]>();
    for (const list of Object.values(SETUP_LIST_NAMES))
      held.set(list, await listWriter(list).list(tx));
    return (values) => {
      const list = LIST_BY_WORD.get(fold(values.list));
      if (!list) return `List must be one of: ${Object.keys(SETUP_LIST_NAMES).join(', ')}.`;
      return {
        label: `${values.list}: ${values.code}`,
        key: `${list}/${fold(values.code)}`,
        names: ['code', 'list'],
        existing: held.get(list)!.find((item) => fold(item.code) === fold(values.code)),
        body: { ...values, list },
      };
    };
  },
  count: countListItems,
  create: (tx, ctx, body) =>
    listWriter(body.list as ListName).create(tx, ctx, without(body as never, 'list')),
  async update(tx, ctx, target) {
    const found = await listOfItem(tx, target.id);
    const list = (LIST_NAMES as readonly string[]).includes(found ?? '')
      ? (found as ListName)
      : 'wait_reason';
    return listWriter(list).update(tx, ctx, target);
  },
};

/** A PM type is found again by its name (a company type, not one made for a single machine). */
export const pmTypes = plantStep('settings/pm-types', async (tx) => {
  const types = (await settingsWriter('settings/pm-types').list(tx)).filter((t) => !t.machineId);
  return (values) => {
    const body: Values = { ...values };
    if (values.categories !== undefined)
      body.categories = values.categories
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
    if (values.doneBy !== undefined) body.doneBy = fold(values.doneBy);
    return {
      label: values.name!,
      key: fold(values.name),
      names: ['name'],
      existing: types.find((t) => fold(t.name) === fold(values.name)),
      body,
    };
  };
});

const KIND_BY_WORD = new Map<string, AssetKind>(
  SERVICE_TYPE_KIND_CHOICES.map((word, i) => [
    fold(word),
    (['amc', 'warranty', 'legal', 'calibration'] as const)[i]!,
  ]),
);

/** A service type is found again by its kind and name; the four built-in types are made first, as the page does. */
export const serviceTypes = plantStep('settings/service-types', async (tx) => {
  const tenant = (await tx.query("SELECT current_setting('app.tenant_id') AS id")).rows[0] as {
    id: string;
  };
  await ensureServiceTypeDefaults(tx, { tenantId: tenant.id });
  const types = await settingsWriter('settings/service-types').list(tx);
  return (values) => {
    const kind = KIND_BY_WORD.get(fold(values.kind));
    if (!kind) return `Kind must be one of: ${SERVICE_TYPE_KIND_CHOICES.join(', ')}.`;
    return {
      label: `${values.kind}: ${values.name}`,
      key: `${kind}/${fold(values.name)}`,
      names: ['kind', 'name'],
      existing: types.find((t) => t.kind === kind && fold(t.name) === fold(values.name)),
      body: { ...values, kind },
    };
  };
});

const LEVEL_BY_WORD = new Map(
  ROSTER_LEVELS.map((word) => [fold(word), word === 'Vendor' ? 'vendor' : word]),
);
const rosterWriter = () => resourceWriter(rosterResource);
/** The roster is read in a window of days; a file may name any day, so it reads them all. */
const ALL_DAYS = { from: '2000-01-01', to: '2999-12-31' };

/** The duty roster: one row per day, shift and person; a row found again changes only its level. */
export const dutyRoster: StepRunner = {
  async load(tx) {
    const shifts = byCode(await settingsWriter('shifts').list(tx));
    const people = await listPersonAdmin(tx);
    const lines = await rosterWriter().list(tx, ALL_DAYS);
    return (values) => {
      const shift = shifts.get(fold(values.shiftCode));
      if (!shift)
        return `Shift "${values.shiftCode}" is not set up yet. Load the Shifts file first.`;
      const same = people.filter((p) => p.active && fold(p.name) === fold(values.person));
      if (same.length === 0)
        return `Nobody called "${values.person}" is on the People list. Load the People file first.`;
      if (same.length > 1)
        return `${same.length} people are called "${values.person}". Put this one on the roster page.`;
      const level = LEVEL_BY_WORD.get(fold(values.level));
      if (!level) return `Level must be one of: ${ROSTER_LEVELS.join(', ')}.`;
      const personId = same[0]!.id;
      return {
        label: `${values.date} ${values.shiftCode}: ${values.person}`,
        key: `${values.date}/${String(shift.id)}/${personId}`,
        names: ['date', 'shiftId', 'personId'],
        existing: lines.find(
          (l) => l.date === values.date && l.shiftId === shift.id && l.personId === personId,
        ),
        body: { date: values.date, shiftId: shift.id, personId, level },
      };
    };
  },
  count: async (tx) => (await rosterWriter().list(tx, ALL_DAYS)).length,
  create: (tx, ctx, body) => rosterWriter().create(tx, ctx, body),
  update: (tx, ctx, target) => rosterWriter().update(tx, ctx, target),
  from: { shiftId: 'shiftCode', personId: 'person' },
};
