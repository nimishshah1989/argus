import type { Config } from '../../../api.js';
import type { FormField } from '../../../ui/v2/crud-model.js';

type Translate = (key: string) => string;

/**
 * Add machine as the old platform does it (Bhaven's review row 36, 22 Dec): first the kind of machine, then that
 * kind's own form. CNC machines (and robots, which sit on the CNC master) carry the controller, asset code and
 * conveyor; conventional, process and utility machines the plain nameplate; a DG set its capacity instead of power.
 * Category, location and cell are picked from the plant's setup, as the old forms' dropdowns were.
 */
export type MachineKind = 'cnc' | 'general' | 'dg';

type Spec = { name: string; kind?: 'date'; required?: boolean };

const ID: Spec = { name: 'code', required: true };
const NAMEPLATE: Spec[] = [{ name: 'make' }, { name: 'model' }, { name: 'serial' }];
const BOUGHT: Spec[] = [{ name: 'year' }, { name: 'purchasedOn', kind: 'date' }];
const PLACE: Spec[] = [
  { name: 'location', required: true },
  { name: 'cell', required: true },
];
const SIZE: Spec[] = [{ name: 'lengthMm' }, { name: 'widthMm' }];
const CATEGORY: Spec[] = [{ name: 'category' }, { name: 'categoryNew' }];

/** Each kind's fields in the old form's order. */
const FIELDS: Record<MachineKind, Spec[]> = {
  cnc: [
    ...CATEGORY,
    ID,
    ...NAMEPLATE,
    { name: 'controller' },
    { name: 'controllerModel' },
    { name: 'controllerSerial' },
    ...BOUGHT,
    { name: 'powerKw' },
    { name: 'efficiency' },
    ...PLACE,
    { name: 'assetCode' },
    { name: 'conveyor' },
    ...SIZE,
  ],
  general: [
    ID,
    ...CATEGORY,
    ...NAMEPLATE,
    ...BOUGHT,
    { name: 'powerKw' },
    { name: 'efficiency' },
    ...PLACE,
    ...SIZE,
  ],
  dg: [ID, { name: 'capacityKva' }, ...NAMEPLATE, ...BOUGHT, ...PLACE, ...SIZE],
};

/** The old picker's kinds by the register's code; any other register takes the plain form. */
export function kindOf(segmentCode: string): MachineKind {
  const code = segmentCode.trim().toLowerCase();
  if (code === 'cnc' || code.startsWith('robot')) return 'cnc';
  if (code === 'dg' || code.startsWith('dg ')) return 'dg';
  return 'general';
}

/** What the plant's setup offers for one register: its categories so far, and the Location and Cell lists. */
export interface MachineLists {
  categories: string[];
  locations: string[];
  cells: string[];
}

const sorted = (values: Iterable<string | null>) =>
  [...new Set([...values].map((v) => (v ?? '').trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );

/**
 * The register's categories are the ones its machines already carry (the plant keeps no separate category list).
 * Locations are Settings' Location list; cells are Settings' Cell list with any cell a machine already sits in, so a
 * plant that has not filled the list still picks from what it has.
 */
export function listsFor(
  config: Pick<Config, 'machines' | 'lists'>,
  segmentId: string,
): MachineLists {
  const active = (list: string) =>
    (config.lists[list] ?? []).filter((item) => item.active).map((item) => item.label);
  return {
    categories: sorted(
      config.machines.filter((m) => m.segment_id === segmentId).map((m) => m.category),
    ),
    locations: sorted(active('location')),
    cells: sorted([...active('cell'), ...config.machines.map((m) => m.cell)]),
  };
}

const choicesOf = (values: readonly string[]) => values.map((v) => ({ value: v, label: v }));

/** A field's picks: the lists for category, location and cell (a text box while a list is empty); L or R for a conveyor. */
function picks(name: string, lists: MachineLists): FormField['choices'] | undefined {
  const list =
    name === 'category'
      ? lists.categories
      : name === 'location'
        ? lists.locations
        : name === 'cell'
          ? lists.cells
          : name === 'conveyor'
            ? ['L', 'R']
            : [];
  return list.length > 0 ? choicesOf(list) : undefined;
}

/** The form for one kind of machine, with its words and its picks. */
export function addMachineFields(
  t: Translate,
  kind: MachineKind,
  lists: MachineLists,
): FormField[] {
  return FIELDS[kind]
    .filter((f) => f.name !== 'category' || lists.categories.length > 0)
    .map((f) => {
      const choices = picks(f.name, lists);
      const kindOfField = choices
        ? { kind: 'choice' as const, choices }
        : f.kind
          ? { kind: f.kind }
          : {};
      return {
        name: f.name,
        label: t(`review.addMachine.${f.name}`),
        ...(f.required ? { required: true } : {}),
        ...kindOfField,
        maxLength: 120,
      };
    });
}

/**
 * What the form sends: the register picked first, then every field filled, trimmed; a new category typed in wins over
 * the one picked. A blank field is left out so its default applies.
 */
export function addMachineBody(
  values: Record<string, string>,
  segmentId: string,
): Record<string, string> {
  const { categoryNew = '', ...rest } = values;
  const filled = Object.fromEntries(
    Object.entries(rest)
      .map(([key, value]) => [key, value.trim()] as const)
      .filter(([, value]) => value !== ''),
  );
  const category = categoryNew.trim();
  return { segmentId, ...filled, ...(category ? { category } : {}) };
}
