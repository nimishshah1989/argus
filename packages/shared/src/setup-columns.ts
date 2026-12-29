import { SETUP_TEMPLATES, setupHeaderKey, type SetupTemplateStep } from './setup.js';

/**
 * Column matching (S83, ADR 0342): a company uploads its own Excel file with its own headings ("M/c No.", "PM Freq").
 * Plain rules propose which of our template columns each of its columns is; the person corrects the proposal, and the
 * file is then checked row by row exactly like a filled template. No AI: the same file always gets the same proposal.
 */

/** The header that carries the person's choice to the preview: one template key per file column, `-` = left out. */
export const SETUP_COLUMNS_HEADER = 'x-setup-columns';
export const SETUP_COLUMN_SKIP = '-';

/** A heading as the rules compare it: lower case, words only, common shop-floor short forms spelled out. */
export function columnWords(heading: string): string {
  const words = heading
    .toLowerCase()
    .replace(/m\s*\/\s*c/g, ' machine ')
    .replace(/&/g, ' and ')
    .replace(/#/g, ' no ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  const SHORT: Record<string, string> = {
    mc: 'machine',
    mach: 'machine',
    num: 'no',
    nos: 'no',
    number: 'no',
    nbr: 'no',
    dt: 'date',
    freq: 'frequency',
    hrs: 'hours',
    hr: 'hours',
    desc: 'description',
    mfg: 'make',
    mfr: 'make',
    manufacturer: 'make',
    min: 'minimum',
    max: 'maximum',
    mob: 'mobile',
    dept: 'department',
    loc: 'location',
  };
  return words.map((w) => SHORT[w] ?? w).join(' ');
}

/** Headings that number the rows of a sheet ("Sr. No."): never a value we keep. */
const ROW_COUNTERS = new Set([
  'sr no',
  's no',
  'sl no',
  'sno',
  'srno',
  'slno',
  'sr',
  'no',
  'index',
]);

const MACHINE_CODE = [
  'machine code',
  'machine no',
  'machine id',
  'machine name',
  'machine',
  'asset code',
  'asset no',
  'asset id',
  'equipment code',
  'equipment no',
  'equipment id',
  'code',
  'tag no',
];
const MACHINE_TYPE = [
  'machine type',
  'type',
  'category',
  'machine category',
  'equipment type',
  'kind',
  'type of machine',
];
const PM_TYPE = ['pm type', 'type of pm', 'pm', 'pm name', 'maintenance type'];

/** Other names a column goes by in plants' own files, as `columnWords` spells them. The template's own heading counts too. */
const ALIASES: Partial<Record<SetupTemplateStep, Record<string, readonly string[]>>> = {
  segments: {
    code: ['code', 'segment', 'department code'],
    name: ['name', 'department', 'segment description', 'description'],
    sort: ['sort', 'sequence', 'seq', 'position'],
    showOnBoard: ['board', 'live board', 'show on board', 'on board'],
  },
  groups: {
    segmentCode: ['segment', 'department'],
    code: ['code', 'group'],
    name: ['name', 'group description', 'description'],
    sort: ['sort', 'sequence', 'seq', 'position'],
  },
  machines: {
    code: MACHINE_CODE,
    category: MACHINE_TYPE,
    segmentCode: ['segment', 'department', 'department code', 'shop'],
    groupCode: ['group', 'line', 'machine group'],
    cell: ['cell', 'cell no', 'cell name'],
    area: ['area', 'bay', 'building', 'plot', 'plant'],
    location: ['location', 'place', 'position'],
    criticality: ['criticality', 'critical', 'class', 'abc', 'abc class', 'category abc'],
    make: ['make', 'brand', 'oem', 'company', 'supplier'],
    model: ['model', 'model no', 'model name'],
    serial: ['serial no', 'serial', 'machine serial no', 'serial number'],
    year: ['year', 'year of make', 'make year', 'yom', 'year of manufacture', 'installation year'],
    status: ['status', 'state', 'condition'],
  },
  shifts: {
    code: ['code', 'shift', 'shift no'],
    name: ['name', 'description', 'shift description'],
    startsAt: ['start', 'start time', 'from', 'in time', 'begins', 'starts'],
    endsAt: ['end', 'end time', 'to', 'out time', 'ends', 'finish'],
  },
  people: {
    name: ['name', 'employee name', 'emp name', 'staff name', 'person', 'employee'],
    shortName: ['short name', 'nick name', 'nickname', 'called'],
    phone: ['phone', 'mobile', 'mobile no', 'phone no', 'contact', 'contact no', 'whatsapp'],
    team: ['team', 'department', 'function'],
    title: ['title', 'designation', 'role', 'post', 'position', 'grade'],
    cell: ['cell', 'work cell', 'cell no'],
    defaultShift: ['shift', 'default shift', 'usual shift', 'shift code'],
  },
  'pm-plans': {
    title: ['plan name', 'pm plan name'],
    machineCode: MACHINE_CODE,
    category: MACHINE_TYPE,
    pmType: PM_TYPE,
    intervalDays: [
      'pm frequency',
      'pm interval',
      'pm cycle',
      'every',
      'frequency',
      'frequency days',
      'interval',
      'interval days',
      'days',
      'periodicity',
      'cycle',
      'cycle days',
    ],
    hours: ['hours', 'duration', 'time', 'time hours', 'time taken', 'man hours'],
    lastDoneOn: ['last done', 'last pm', 'last pm date', 'last date', 'done on', 'last done date'],
  },
  glossary: {
    source: ['word', 'floor word', 'local word', 'term', 'gujarati', 'local'],
    english: ['english', 'meaning', 'english word', 'translation'],
    direction: ['written in', 'script', 'language'],
  },
  'pm-checklists': {
    category: MACHINE_TYPE,
    pmType: PM_TYPE,
    section: ['section', 'system', 'area', 'group', 'head'],
    point: [
      'point',
      'check point',
      'checkpoint',
      'check points',
      'activity',
      'description',
      'item',
      'check',
      'checks',
      'parameter',
      'what to check',
    ],
    mandatory: ['must do', 'mandatory', 'compulsory', 'required', 'must'],
    unit: ['unit', 'uom', 'units'],
    min: ['minimum', 'lower limit', 'low', 'min value'],
    max: ['maximum', 'upper limit', 'high', 'max value'],
  },
};

/**
 * How well a heading names a column, 0 to 100. A plan's or due date ("Plan Dt") is not proposed as "Last done on": the
 * two mean different things, so the person chooses.
 */
function score(step: SetupTemplateStep, heading: string, key: string, header: string): number {
  if (setupHeaderKey(heading) === setupHeaderKey(header)) return 100;
  const words = columnWords(heading);
  if (!words) return 0;
  const names = [columnWords(header), ...(ALIASES[step]?.[key] ?? [])];
  if (names.includes(words)) return 90;
  const said = new Set(words.split(' '));
  let best = 0;
  for (const name of names) {
    const parts = name.split(' ');
    const hit = parts.filter((p) => said.has(p)).length;
    if (hit === 0) continue;
    // Every word of the name is in the heading ("Machine Code No." holds "machine code"), weighed by how much of the
    // heading the name explains, so "Machine type" wins over "Machine" for the heading "Machine Type".
    if (hit === parts.length) best = Math.max(best, 50 + Math.round((30 * hit) / said.size));
  }
  return best;
}

/** A column of numbers 1, 2, 3 … that only counts the rows. */
export const countsRows = (values: readonly string[]): boolean =>
  values.length >= 2 && values.every((v, i) => v.trim() === String(i + 1));

export interface ColumnGuess {
  /** The template key the column is read as, or null when it is left out. */
  key: string | null;
  /** True when the file's heading is the template's own heading: nothing to check. */
  exact: boolean;
}

/**
 * One proposal for each of the file's columns. Each template column is given at most once, the best-named heading
 * first; a heading that names nothing well enough, or only counts the rows, is left out.
 */
export function guessColumns(
  step: SetupTemplateStep,
  headings: readonly string[],
  firstValues: readonly (readonly string[])[] = [],
): ColumnGuess[] {
  const template = SETUP_TEMPLATES[step];
  const pairs: { at: number; key: string; points: number }[] = [];
  headings.forEach((heading, at) => {
    const words = columnWords(heading);
    if (ROW_COUNTERS.has(words) || countsRows(firstValues[at] ?? [])) return;
    for (const column of template) {
      const points = score(step, heading, column.key, column.header);
      if (points >= 50) pairs.push({ at, key: column.key, points });
    }
  });
  pairs.sort((a, b) => b.points - a.points || a.at - b.at);
  const out: ColumnGuess[] = headings.map(() => ({ key: null, exact: false }));
  const given = new Set<string>();
  for (const pair of pairs) {
    if (out[pair.at]!.key !== null || given.has(pair.key)) continue;
    out[pair.at] = { key: pair.key, exact: pair.points === 100 };
    given.add(pair.key);
  }
  return out;
}

/** The template columns that must be filled but no column is read as. */
export function missingColumns(
  step: SetupTemplateStep,
  keys: readonly (string | null)[],
): string[] {
  return SETUP_TEMPLATES[step]
    .filter((column) => column.required && !keys.includes(column.key))
    .map((column) => column.header);
}

/** The choice as the header carries it: `code,category,-,cell`. */
export const columnsHeader = (keys: readonly (string | null)[]): string =>
  keys.map((key) => key ?? SETUP_COLUMN_SKIP).join(',');

/** The header read back; null when it is not a list of this step's keys. */
export function readColumnsHeader(step: SetupTemplateStep, raw: string): (string | null)[] | null {
  const known = new Set(SETUP_TEMPLATES[step].map((column) => column.key));
  const keys = raw.split(',').map((key) => key.trim());
  if (keys.length === 0 || keys.length > 200) return null;
  if (keys.some((key) => key !== SETUP_COLUMN_SKIP && !known.has(key))) return null;
  return keys.map((key) => (key === SETUP_COLUMN_SKIP ? null : key));
}

const PER_YEAR: Record<string, number> = {
  daily: 1,
  day: 1,
  d: 1,
  weekly: 7,
  week: 7,
  w: 7,
  fortnightly: 14,
  monthly: 30,
  month: 30,
  m: 30,
  bimonthly: 60,
  'bi monthly': 60,
  quarterly: 90,
  quarter: 90,
  q: 90,
  'half yearly': 180,
  halfyearly: 180,
  'six monthly': 180,
  '6 monthly': 180,
  h: 180,
  hy: 180,
  yearly: 365,
  annual: 365,
  annually: 365,
  year: 365,
  y: 365,
};
const UNIT_DAYS: Record<string, number> = { day: 1, week: 7, month: 30, year: 365 };

/**
 * How often, in days, from the words plants write ("Monthly", "Q", "Every 2 weeks", "6 months"); null when the words
 * say no period. A month is 30 days and a quarter 90, as the template's own help says.
 */
export function frequencyDays(text: string): number | null {
  const words = columnWords(text)
    .replace(/\bevery\b|\bonce\b|\ba\b|\bin\b|\bper\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (words in PER_YEAR) return PER_YEAR[words]!;
  const counted = /^(\d{1,3}) ?(day|week|month|year)s?$/.exec(words);
  return counted ? Number(counted[1]) * UNIT_DAYS[counted[2]!]! : null;
}
