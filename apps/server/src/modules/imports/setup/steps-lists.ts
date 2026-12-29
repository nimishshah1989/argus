import {
  LIST_NAMES,
  SERVICE_TYPE_KIND_CHOICES,
  SETUP_LIST_NAMES,
  type AssetKind,
  type ListName,
} from '@uptimo/shared';
import {
  countListItems,
  ensureServiceTypeDefaults,
  listOfItem,
  settingsWriter,
} from '../../plant/index.js';
import { fold, plantStep, without, type StepRunner, type Values } from './step-kit.js';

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
