import { z } from 'zod';
import { PM_READING_UNITS } from './pm-checklist-item.js';

/**
 * Company setup (ADR 0135): the steps an admin walks through to bring a plant onto the platform, and the
 * upload template of each step that has one. One list is the checklist on the screen, the template a person
 * downloads, and the columns the server accepts, so the three can never disagree.
 */

/** How a cell is read: a spreadsheet stores a date as a day count and a time as a part of a day. */
export type SetupColumnKind = 'text' | 'number' | 'day' | 'clock' | 'choice';

export interface SetupColumn {
  /**
   * The name the loader knows the value by. Mostly the settings contract's own key (`machineCreateSchema.code`); a
   * `…Code` key names another row by its code (`segmentCode`), which the loader turns into that row's id.
   */
  key: string;
  /** The column heading in the file, as a person reads it. */
  header: string;
  required?: boolean;
  kind: SetupColumnKind;
  choices?: readonly string[];
  /** One line for the "How to fill" sheet. */
  help: string;
}

export const SETUP_TEMPLATE_STEPS = [
  'segments',
  'groups',
  'machines',
  'shifts',
  'people',
  'pm-plans',
  'glossary',
  'pm-checklists',
] as const;
export type SetupTemplateStep = (typeof SETUP_TEMPLATE_STEPS)[number];

/** Every step of the checklist, in the order they depend on each other (a machine names its segment). */
export const SETUP_STEPS = [
  'company',
  ...SETUP_TEMPLATE_STEPS.slice(0, 5),
  'access',
  'pm-plans',
  'glossary',
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export const isSetupTemplateStep = (value: string): value is SetupTemplateStep =>
  (SETUP_TEMPLATE_STEPS as readonly string[]).includes(value);

const text = (key: string, header: string, help: string, required = false): SetupColumn => ({
  key,
  header,
  help,
  required,
  kind: 'text',
});

const YES_NO = ['Yes', 'No'] as const;

export const SETUP_TEMPLATES: Record<SetupTemplateStep, readonly SetupColumn[]> = {
  segments: [
    text(
      'code',
      'Segment code',
      'A short code you will use everywhere, such as CNC or UTIL.',
      true,
    ),
    text('name', 'Segment name', 'The name people say on the floor.', true),
    { key: 'sort', header: 'Order', kind: 'number', help: 'Position in lists, 0 first.' },
    {
      key: 'showOnBoard',
      header: 'Show on live board',
      kind: 'choice',
      choices: YES_NO,
      help: 'Yes or No. Leave empty for Yes.',
    },
  ],
  groups: [
    text(
      'segmentCode',
      'Segment code',
      'The segment this group belongs to. Fill Segments first.',
      true,
    ),
    text('code', 'Group code', 'A short code, unique inside its segment.', true),
    text('name', 'Group name', 'The name people say on the floor.', true),
    { key: 'sort', header: 'Order', kind: 'number', help: 'Position in lists, 0 first.' },
  ],
  machines: [
    text('code', 'Machine code', 'The number painted on the machine, such as VC-12.', true),
    text('category', 'Machine type', 'VMC, HMC, Compressor and so on.'),
    text('segmentCode', 'Segment code', 'Must match a code from the Segments file.'),
    text('groupCode', 'Group code', 'Must match a code from the Groups file, in the same segment.'),
    text('cell', 'Cell', 'The floor area the machine stands in, as reports name it.'),
    text('area', 'Area', 'Building or bay.'),
    text('location', 'Location', 'Where exactly it stands.'),
    {
      key: 'criticality',
      header: 'Criticality',
      kind: 'choice',
      choices: ['A', 'B', 'C'],
      help: 'A stops the plant, B slows it, C can wait. Leave empty for B.',
    },
    text('make', 'Make', 'The manufacturer.'),
    text('model', 'Model', 'The model name or number.'),
    text('serial', 'Serial number', 'From the name plate.'),
    { key: 'year', header: 'Year', kind: 'number', help: 'Year of manufacture, such as 2019.' },
    {
      key: 'status',
      header: 'Status',
      kind: 'choice',
      choices: ['active', 'idle', 'scrapped'],
      help: 'Leave empty for active.',
    },
  ],
  shifts: [
    text('code', 'Shift code', 'A short code, such as 1, 2, 3 or G.', true),
    text('name', 'Shift name', 'The name people say, such as First shift.', true),
    { key: 'startsAt', header: 'Starts at', kind: 'clock', required: true, help: 'Like 07:00.' },
    {
      key: 'endsAt',
      header: 'Ends at',
      kind: 'clock',
      required: true,
      help: 'Like 15:30. A shift that ends after midnight is fine.',
    },
  ],
  people: [
    text('name', 'Full name', 'As it should appear on tickets and reports.', true),
    text('shortName', 'Short name', 'What colleagues call them.'),
    text('phone', 'Phone', 'With the country code and no spaces, like +919876543210.'),
    {
      key: 'team',
      header: 'Team',
      kind: 'choice',
      required: true,
      choices: ['maintenance', 'production', 'vendor'],
      help: 'maintenance, production or vendor.',
    },
    text('title', 'Title', 'Fitter, Engineer, Supervisor and so on.'),
    text('cell', 'Cell', 'The cell they usually work in.'),
    text('defaultShift', 'Usual shift', 'A shift code from the Shifts file.'),
  ],
  'pm-plans': [
    text(
      'title',
      'Plan name',
      'Such as Quarterly PM. Leave empty on a PM type row, or to keep the name a plan already has.',
    ),
    text('machineCode', 'Machine code', 'One machine. Leave empty to plan a whole machine type.'),
    text('category', 'Machine type', 'Every machine of this type. Fill this or Machine code.'),
    text(
      'pmType',
      'PM type',
      'Leave empty for the full PM. Otherwise a PM type from PM setup, such as Weekly lubrication, with a Machine code.',
    ),
    {
      key: 'intervalDays',
      header: 'Every (days)',
      kind: 'number',
      help: 'How often the job repeats, in days. 90 is every quarter. A new full PM needs it; on a PM type row, empty keeps what the type says.',
    },
    {
      key: 'hours',
      header: 'Hours',
      kind: 'number',
      help: 'How long one PM takes, in hours, such as 1.5.',
    },
    {
      key: 'lastDoneOn',
      header: 'Last done on',
      kind: 'day',
      help: 'A date like 2026-11-14. The next PM is counted from it. Leave empty if it was never done.',
    },
  ],
  glossary: [
    text('source', 'Word used on the floor', 'The word as people write or say it.', true),
    text('english', 'English meaning', 'What it means in plain English.', true),
    {
      key: 'direction',
      header: 'Written in',
      kind: 'choice',
      choices: ['gu', 'gu-Latn', 'en'],
      help: 'gu for Gujarati script, gu-Latn for Gujarati in English letters, en for English.',
    },
  ],
  'pm-checklists': [
    text(
      'category',
      'Machine type',
      'VMC, HMC, Compressor and so on, as the machines list spells it.',
      true,
    ),
    text(
      'pmType',
      'PM type',
      'Leave empty for the full PM. Otherwise a PM type from PM setup that is set for this machine type.',
    ),
    text(
      'section',
      'Section',
      'The part of the form the point sits in, such as Mechanical. Optional.',
    ),
    text('point', 'Point', 'What to check or measure, such as Spindle oil level.', true),
    {
      key: 'mandatory',
      header: 'Must do',
      kind: 'choice',
      choices: YES_NO,
      help: 'Yes means the PM cannot be closed without it. Leave empty for No.',
    },
    {
      key: 'unit',
      header: 'Unit',
      kind: 'choice',
      choices: PM_READING_UNITS,
      help: 'Fill it when the point is a reading, such as mm or bar. Leave empty for a plain tick.',
    },
    {
      key: 'min',
      header: 'Min',
      kind: 'number',
      help: 'The lowest allowed reading. Needs a Unit.',
    },
    {
      key: 'max',
      header: 'Max',
      kind: 'number',
      help: 'The highest allowed reading. Needs a Unit.',
    },
  ],
};

/**
 * Two invented rows per template (S83): shown under the columns on the list's upload panel, so a person sees what a
 * filled file looks like before downloading it. Keys are the columns' own; an absent key is an empty cell.
 */
export const SETUP_SAMPLES: Record<SetupTemplateStep, readonly Record<string, string>[]> = {
  segments: [
    { code: 'CNC', name: 'CNC machining', sort: '0', showOnBoard: 'Yes' },
    { code: 'UTIL', name: 'Utilities', sort: '1', showOnBoard: 'No' },
  ],
  groups: [
    { segmentCode: 'CNC', code: 'VMC', name: 'Vertical machining', sort: '0' },
    { segmentCode: 'UTIL', code: 'AIR', name: 'Compressed air', sort: '0' },
  ],
  machines: [
    {
      code: 'VC-11',
      category: 'VMC',
      segmentCode: 'CNC',
      groupCode: 'VMC',
      cell: '2',
      criticality: 'A',
    },
    {
      code: 'CP-01',
      category: 'Compressor',
      segmentCode: 'UTIL',
      groupCode: 'AIR',
      criticality: 'B',
    },
  ],
  shifts: [
    { code: '1', name: 'First shift', startsAt: '07:00', endsAt: '15:30' },
    { code: '3', name: 'Night shift', startsAt: '23:30', endsAt: '07:00' },
  ],
  people: [
    {
      name: 'Test Fitter',
      shortName: 'Fitter',
      team: 'maintenance',
      title: 'Fitter',
      defaultShift: '1',
    },
    { name: 'Test Operator', team: 'production', title: 'Operator', cell: '2' },
  ],
  'pm-plans': [
    { machineCode: 'VC-11', intervalDays: '90', hours: '4', lastDoneOn: '2026-12-01' },
    { machineCode: 'VC-11', pmType: 'Weekly lubrication', intervalDays: '7', hours: '0.5' },
  ],
  glossary: [
    { source: 'chuck jam', english: 'Chuck jammed', direction: 'en' },
    { source: 'tel leak', english: 'Oil leak', direction: 'gu-Latn' },
  ],
  'pm-checklists': [
    { category: 'VMC', section: 'Mechanical', point: 'Spindle oil level', mandatory: 'Yes' },
    {
      category: 'VMC',
      section: 'Mechanical',
      point: 'Spindle run-out',
      mandatory: 'Yes',
      unit: 'mm',
      min: '0',
      max: '0.01',
    },
  ],
};

/** The file name of a step's template: `argus-setup-machines.xlsx`. */
export const setupTemplateFile = (step: SetupTemplateStep): string => `argus-setup-${step}.xlsx`;

/** A heading as it is compared: letter case, extra spaces and a trailing `*` (the required mark) do not matter. */
export const setupHeaderKey = (header: string): string => {
  const text = header.trim();
  let end = text.length;
  while (end > 0 && /[*\s]/.test(text[end - 1]!)) end -= 1;
  return text.slice(0, end).replace(/\s+/g, ' ').toLowerCase();
};

export const SETUP_MAX_ROWS = 5000;

/**
 * The lists a PDF can be read into (ADR 0136). Never People: names are removed from a document's text before it
 * leaves the server, so a list of people would come back as placeholders.
 */
export const SETUP_DOCUMENT_STEPS = SETUP_TEMPLATE_STEPS.filter((step) => step !== 'people');
export type SetupDocumentStep = Exclude<SetupTemplateStep, 'people'>;
export const isSetupDocumentStep = (step: string): step is SetupDocumentStep =>
  (SETUP_DOCUMENT_STEPS as readonly string[]).includes(step);
/** One reading is one model call with a bounded answer, so a document is kept short. */
export const SETUP_DOCUMENT_MAX_PAGES = 10;
export const SETUP_DOCUMENT_MAX_CHARS = 60_000;
export const SETUP_MAX_BYTES = 5 * 1024 * 1024;

const rowState = z.enum(['new', 'change', 'same', 'error']);
export type SetupRowState = z.infer<typeof rowState>;

export const setupRowSchema = z
  .object({
    /** The row of the file, 2 for the first row under the headings. */
    row: z.number().int(),
    state: rowState,
    /** What names the row to a person: the machine code, the person's name. */
    label: z.string(),
    /** Why the row cannot be loaded; null unless `state` is `error`. */
    problem: z.string().nullable(),
    /** The cells as they were read, by column heading. */
    cells: z.record(z.string(), z.string()),
    /** The headings of the cells that differ from what the plant already holds. */
    changed: z.array(z.string()),
    /** The page of the document the row was read from; null for a row of a spreadsheet. */
    page: z.number().int().nullable(),
  })
  .strict();
export type SetupRow = z.infer<typeof setupRowSchema>;

const counts = z
  .object({ new: z.number(), change: z.number(), same: z.number(), error: z.number() })
  .strict();

export const setupPreviewSchema = z
  .object({
    batchId: z.guid(),
    step: z.enum(SETUP_TEMPLATE_STEPS),
    fileName: z.string().nullable(),
    headers: z.array(z.string()),
    counts,
    rows: z.array(setupRowSchema),
  })
  .strict();
export type SetupPreview = z.infer<typeof setupPreviewSchema>;

export const setupApplySchema = z
  .object({ batchId: z.guid(), step: z.enum(SETUP_TEMPLATE_STEPS), counts })
  .strict();
export type SetupApply = z.infer<typeof setupApplySchema>;

/** A PDF handed over for reading: the reader works in the background, the screen asks for the result. */
export const setupDocumentSchema = z
  .object({ documentId: z.guid(), pages: z.number().int() })
  .strict();
export type SetupDocument = z.infer<typeof setupDocumentSchema>;

export const setupDocumentResultSchema = z
  .object({
    status: z.enum(['reading', 'ready', 'failed']),
    /** Why the reading failed, in words a person can act on. */
    problem: z.string().nullable(),
    /** The rows that were read, checked like a file's rows; nothing is saved until they are loaded. */
    preview: setupPreviewSchema.nullable(),
    /** Values the reader gave that are not on the page it named; they were left out. */
    dropped: z.number().int(),
  })
  .strict();
export type SetupDocumentResult = z.infer<typeof setupDocumentResultSchema>;

/** The reader's answer as stored: one row per entry found, each cell by its template heading. */
export const setupReadOutputSchema = z
  .object({
    rows: z.array(
      z.object({ page: z.number().int(), cells: z.record(z.string(), z.string()) }).strict(),
    ),
    /** Values the reader gave that are not on the page it named; left out. */
    dropped: z.number().int(),
  })
  .strict();
export type SetupReadOutput = z.infer<typeof setupReadOutputSchema>;

export const setupProgressSchema = z
  .object({
    steps: z.array(
      z
        .object({
          step: z.enum(SETUP_STEPS),
          /** How many rows the plant holds for this step; null for a step that is a link to another page. */
          count: z.number().nullable(),
          /** When a file of this step was last loaded. */
          lastLoadedAt: z.string().datetime().nullable(),
        })
        .strict(),
    ),
    /** Whether a PDF can be read here, and if not, what is missing. */
    documents: z.object({ available: z.boolean(), reason: z.string().nullable() }).strict(),
  })
  .strict();
export type SetupProgress = z.infer<typeof setupProgressSchema>;
