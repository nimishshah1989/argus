import { z } from 'zod';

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
] as const;
export type SetupTemplateStep = (typeof SETUP_TEMPLATE_STEPS)[number];

/** Every step of the checklist, in the order they depend on each other (a machine names its segment). */
export const SETUP_STEPS = [
  'company',
  ...SETUP_TEMPLATE_STEPS.slice(0, 5),
  'access',
  ...SETUP_TEMPLATE_STEPS.slice(5),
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
    text('title', 'Plan name', 'Such as Quarterly PM.', true),
    text('machineCode', 'Machine code', 'One machine. Leave empty to plan a whole machine type.'),
    text('category', 'Machine type', 'Every machine of this type. Fill this or Machine code.'),
    {
      key: 'intervalDays',
      header: 'Every (days)',
      kind: 'number',
      required: true,
      help: 'How often the job repeats, in days. 90 is every quarter.',
    },
    {
      key: 'lastDoneOn',
      header: 'Last done on',
      kind: 'day',
      help: 'A date like 2026-11-14. Leave empty if it was never done.',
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
};

/** The file name of a step's template: `argus-setup-machines.xlsx`. */
export const setupTemplateFile = (step: SetupTemplateStep): string => `argus-setup-${step}.xlsx`;

/** A heading as it is compared: letter case, extra spaces and a trailing `*` (the required mark) do not matter. */
export const setupHeaderKey = (header: string): string => {
  const text = header.trim();
  let end = text.length;
  while (end > 0 && (text[end - 1] === '*' || text[end - 1] === ' ')) end -= 1;
  return text.slice(0, end).replace(/\s+/g, ' ').toLowerCase();
};

export const SETUP_MAX_ROWS = 5000;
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
    cells: z.record(z.string()),
    /** The headings of the cells that differ from what the plant already holds. */
    changed: z.array(z.string()),
  })
  .strict();
export type SetupRow = z.infer<typeof setupRowSchema>;

const counts = z
  .object({ new: z.number(), change: z.number(), same: z.number(), error: z.number() })
  .strict();

export const setupPreviewSchema = z
  .object({
    batchId: z.string().uuid(),
    step: z.enum(SETUP_TEMPLATE_STEPS),
    fileName: z.string().nullable(),
    headers: z.array(z.string()),
    counts,
    rows: z.array(setupRowSchema),
  })
  .strict();
export type SetupPreview = z.infer<typeof setupPreviewSchema>;

export const setupApplySchema = z
  .object({ batchId: z.string().uuid(), step: z.enum(SETUP_TEMPLATE_STEPS), counts })
  .strict();
export type SetupApply = z.infer<typeof setupApplySchema>;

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
  })
  .strict();
export type SetupProgress = z.infer<typeof setupProgressSchema>;
