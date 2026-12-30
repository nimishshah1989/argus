import type { SetupColumn } from './setup.js';

/**
 * The setup templates of the lists a new company would otherwise type in one by one (S83): Settings > Lists in one
 * file, the PM types, and the service types the services file names.
 */
/** The Kind column of the service types file: one word per kind a type can have (ADR 0343). */
export const SERVICE_TYPE_KIND_CHOICES = ['AMC', 'Warranty', 'Legal test', 'Calibration'] as const;

/** The lists of Settings > Lists a lists file fills, by the name the page gives each (its List column). */
export const SETUP_LIST_NAMES = {
  'Wait reasons': 'wait_reason',
  'Work types': 'work_type',
  'Quick problems': 'quick_problem',
  'Breakdown categories': 'breakdown_category',
  'Lockout steps': 'lockout_step',
  'Failure codes': 'failure_code',
  Locations: 'location',
  Cells: 'cell',
  'Machine types': 'machine_category',
  'Machine capacities': 'machine_capacity',
} as const;

/** Who does a PM of a type, as the PM types file words it. */
export const SETUP_PM_DONE_BY = ['Maintenance', 'Operator'] as const;

/** The Kind column of the services file, in the Services page's order (ADR 0343). */
export const SERVICE_KIND_CHOICES = ['AMC and warranty', 'Legal test', 'Calibration'] as const;

/** The rungs of the escalation ladder, as the roster file words them. */
export const ROSTER_LEVELS = ['L1', 'L2', 'L3', 'L4', 'Vendor'] as const;

/** The Level column of the logins file: the built-in roles a person's own login can have, as people say them. */
export const SETUP_LOGIN_ROLES = {
  Operator: 'operator',
  Technician: 'technician',
  Supervisor: 'supervisor',
  Head: 'head',
  'Plant head': 'plant_head',
  Admin: 'admin',
} as const;

const YES_NO = ['Yes', 'No'] as const;
const text = (key: string, header: string, help: string, required = false): SetupColumn => ({
  key,
  header,
  help,
  required,
  kind: 'text',
});

export const SETUP_MORE_TEMPLATES = {
  // ADR 0343: one line per machine. Type is one of the company's own types under that kind (Settings > Services).
  services: [
    text(
      'machineCode',
      'Machine code',
      'The machine the line is on. Must be on the Machines list.',
      true,
    ),
    {
      key: 'group',
      header: 'Kind',
      kind: 'choice',
      required: true,
      choices: SERVICE_KIND_CHOICES,
      help: 'AMC and warranty, Legal test or Calibration.',
    },
    text('typeName', 'Type', 'One of the types set under that kind in Settings > Services.', true),
    {
      key: 'startsOn',
      header: 'Start or last test',
      kind: 'day',
      required: true,
      help: 'When the contract started, or when the test or calibration was last done. A date like 2026-01-01.',
    },
    {
      key: 'months',
      header: 'Months',
      kind: 'number',
      required: true,
      help: 'How long the contract runs, or how long the test stays valid. 12 is one year.',
    },
    text('vendor', 'Vendor', 'Who does the work: the machine maker, an inspector, a lab.'),
    text('reference', 'Reference', 'Contract or certificate number.'),
  ],
  // Settings > Lists in one file: the List column names the list (Wait reasons, Cells...), one row per entry.
  lists: [
    {
      key: 'list',
      header: 'List',
      kind: 'choice',
      required: true,
      choices: Object.keys(SETUP_LIST_NAMES),
      help: 'Which list the entry is on, as Settings > Lists names it, such as Wait reasons or Cells.',
    },
    text('code', 'Code', 'A short code, unique inside its list, such as SPARES.', true),
    text('label', 'Label', 'The words people see, such as Waiting for spares.', true),
    text('labelGu', 'Gujarati', 'The label in Gujarati. Optional.'),
    text('labelHi', 'Hindi', 'The label in Hindi. Optional.'),
    { key: 'sort', header: 'Order', kind: 'number', help: 'Position in the list, 0 first.' },
    {
      key: 'pausesSla',
      header: 'Stops the clock',
      kind: 'choice',
      choices: YES_NO,
      help: 'Wait reasons only: Yes stops the ticket clock while the job waits for this. Leave empty for No.',
    },
    {
      key: 'needsLockout',
      header: 'Needs lockout',
      kind: 'choice',
      choices: YES_NO,
      help: 'Work types and breakdown categories only: Yes means the lockout steps come before Start.',
    },
  ],
  // ADR 0278: the PM types beside the full PM. Its checklist comes from the PM checklists file.
  'pm-types': [
    text('name', 'PM type', 'Such as Weekly lubrication or Daily oil check.', true),
    text(
      'categories',
      'Machine types',
      'The machine types it is for, as the machines list spells them, split by commas: VMC, HMC.',
    ),
    {
      key: 'intervalDays',
      header: 'Every (days)',
      kind: 'number',
      required: true,
      help: 'How often it comes round, in days. Under 7, or done by the operator, it is a daily check.',
    },
    {
      key: 'standardMinutes',
      header: 'Minutes',
      kind: 'number',
      help: 'How long one takes, in minutes.',
    },
    {
      key: 'doneBy',
      header: 'Done by',
      kind: 'choice',
      choices: SETUP_PM_DONE_BY,
      help: 'Maintenance (a job on the Desk) or Operator (a tick at the machine). Leave empty for Maintenance.',
    },
    {
      key: 'askProduction',
      header: 'Ask production',
      kind: 'choice',
      choices: YES_NO,
      help: 'Yes means production agrees the day first. Leave empty for No.',
    },
    {
      key: 'coveredByBigger',
      header: 'Covered by a bigger PM',
      kind: 'choice',
      choices: YES_NO,
      help: 'Yes means a full PM on the machine counts as this one too. Leave empty for No.',
    },
  ],
  // ADR 0343: the company's own types under each kind of Settings > Services, before the services file uses them.
  'service-types': [
    {
      key: 'kind',
      header: 'Kind',
      kind: 'choice',
      required: true,
      choices: SERVICE_TYPE_KIND_CHOICES,
      help: 'AMC, Warranty, Legal test or Calibration.',
    },
    text(
      'name',
      'Type name',
      'Such as AMC (Comprehensive), Pressure vessel test or Spindle runout check.',
      true,
    ),
    text('form', 'Form', 'Legal tests only: the form the certificate is on, such as Form 9.'),
    {
      key: 'months',
      header: 'Months',
      kind: 'number',
      help: 'How long one lasts or how often it is due.',
    },
  ],
  // The duty roster (ticket 31): who is on which rung of the ladder, by day and shift. Settings > Duty roster copies
  // a week forward, so a file of the first week or month is enough.
  'duty-roster': [
    { key: 'date', header: 'Date', kind: 'day', required: true, help: 'A date like 2027-01-04.' },
    text('shiftCode', 'Shift code', 'Must match a code from the Shifts file.', true),
    text('person', 'Person', 'The full name, as on the People list.', true),
    {
      key: 'level',
      header: 'Level',
      kind: 'choice',
      required: true,
      choices: ROSTER_LEVELS,
      help: 'L1 is called first, then L2, L3 and L4. Vendor for an outside firm on call.',
    },
  ],
  // A sign-in for a person on the People list. No password column: each new login gets a one-time password, shown
  // once after Load to hand out, and changed at the first sign-in.
  logins: [
    text('person', 'Person', 'The full name, as on the People list.', true),
    text('username', 'Username', 'Small letters, digits, dot or dash, such as ravi.patel.', true),
    {
      key: 'role',
      header: 'Level',
      kind: 'choice',
      required: true,
      choices: Object.keys(SETUP_LOGIN_ROLES),
      help: 'What the login may see and change. Never above your own.',
    },
  ],
} satisfies Record<
  'services' | 'lists' | 'pm-types' | 'service-types' | 'duty-roster' | 'logins',
  readonly SetupColumn[]
>;
