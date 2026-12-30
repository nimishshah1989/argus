import { z } from 'zod';
import {
  SETUP_STEPS,
  SETUP_TEMPLATE_STEPS,
  isSetupTemplateStep,
  setupRowSchema,
  type SetupTemplateStep,
} from './setup.js';

/**
 * The whole company in one workbook (ADR 0360): one tab per setup list, filled by a person who never opens the
 * settings pages. Each tab is the list's own template, so the columns, their checks and the loader stay one thing.
 */

export const SETUP_WORKBOOK_FILE = 'uptimo-setup-workbook.xlsx';

/** The lists in the order a company fills them in: a load leans on the lists before it (machines name a segment). */
/**
 * Lists set up only through their own upload, never the workbook or the setup sheet (ADR 0364): a Logins row makes a
 * login with a one-time first password, which only that list's own upload hands to the admin, once. Making logins is
 * also the admin's alone, and the setup sheet may be filled by a login that is not an admin.
 */
export const SETUP_OWN_UPLOAD_STEPS: readonly SetupTemplateStep[] = ['logins'];

export const SETUP_WORKBOOK_STEPS: readonly SetupTemplateStep[] = [
  ...SETUP_STEPS.filter(isSetupTemplateStep),
  ...SETUP_TEMPLATE_STEPS.filter((step) => !(SETUP_STEPS as readonly string[]).includes(step)),
].filter((step) => !SETUP_OWN_UPLOAD_STEPS.includes(step));

/** The last column of every list tab: Uptimo's word on the row. Never read as data. */
export const WORKBOOK_STATUS_HEADER = 'Uptimo says';
/** What the status cell of the two rows under the headings says; a row marked so is never loaded. */
export const WORKBOOK_HELP_MARK = 'Help row, Uptimo skips it';
export const WORKBOOK_EXAMPLE_MARK = 'Example row, Uptimo skips it';

export const WORKBOOK_COMPANY_TAB = 'Your company';
export const WORKBOOK_START_TAB = 'Start here';
export const WORKBOOK_GUIDE_TAB = 'Column guide';

/**
 * The lists a company cannot run without (ADR 0361): only these make up the overall percentage. Every other list is
 * good to have, shown with its own state, and never holds go-live back.
 */
export const SETUP_MUST_STEPS: readonly SetupTemplateStep[] = [
  'segments',
  'machines',
  'shifts',
  'people',
  'pm-plans',
];
export const isSetupOptional = (step: string): boolean =>
  !(SETUP_MUST_STEPS as readonly string[]).includes(step);
/** The good-to-have lists the "Your company" tab asks about: answering No closes them. */
export const SETUP_ASKED_STEPS: readonly SetupTemplateStep[] = [
  'groups',
  'glossary',
  'pm-checklists',
  'services',
];

/**
 * What the company said about itself on the "Your company" tab: how many machines and people it has (the totals the
 * percentages count against), and which optional lists it does not keep. Stored as the setting `setup.targets`.
 */
export const setupTargetsSchema = z
  .object({
    machines: z.number().int().min(0).max(100_000).nullable(),
    people: z.number().int().min(0).max(100_000).nullable(),
    notKept: z.array(z.enum(SETUP_TEMPLATE_STEPS)),
  })
  .strict();
export type SetupTargets = z.infer<typeof setupTargetsSchema>;
export const SETUP_TARGETS_SETTING = 'setup.targets';

/** The questions of the "Your company" tab, one row each: the question in column A, the answer in column B. */
export const WORKBOOK_COMPANY_QUESTIONS = {
  machines: 'How many machines do you have in all?',
  people: 'How many people will use Uptimo (maintenance and production)?',
} as const;
/** The question that asks whether an optional list is kept, by its tab name. */
export const workbookKeptQuestion = (tab: string): string => `Do you keep a ${tab} list?`;

const counts = z
  .object({ new: z.number(), change: z.number(), same: z.number(), error: z.number() })
  .strict();

export const setupWorkbookTabSchema = z
  .object({
    step: z.enum(SETUP_TEMPLATE_STEPS),
    tab: z.string(),
    /** Why the tab as a whole was not read (a heading changed, a column missing); null when its rows were read. */
    problem: z.string().nullable(),
    counts,
    rows: z.array(setupRowSchema),
  })
  .strict();
export type SetupWorkbookTab = z.infer<typeof setupWorkbookTabSchema>;

export const setupWorkbookResultSchema = z
  .object({
    /** False for a check: everything was tried and rolled back. True when the rows that could be saved were. */
    loaded: z.boolean(),
    fileName: z.string().nullable(),
    /** What the "Your company" tab said; null when the tab is missing or empty. */
    targets: setupTargetsSchema.nullable(),
    /** One entry per list tab that had rows, in the order they were loaded. */
    tabs: z.array(setupWorkbookTabSchema),
  })
  .strict();
export type SetupWorkbookResult = z.infer<typeof setupWorkbookResultSchema>;

export const setupListProgressSchema = z
  .object({
    step: z.enum(SETUP_TEMPLATE_STEPS),
    must: z.boolean(),
    /** Entries the company holds; for PM plans, the machines a full PM plan covers. */
    done: z.number().int(),
    /** What `done` counts against; null when the list has no natural total (shifts, segments). */
    total: z.number().int().nullable(),
    /** 0 to 100; null when the total is not known yet (the "Your company" tab is not answered). */
    percent: z.number().int().min(0).max(100).nullable(),
    state: z.enum(['done', 'partial', 'empty', 'not-kept', 'no-total']),
    /** In plain words, what is left; empty when nothing is. */
    missing: z.string(),
    /** Rows the latest load of this list could not save. */
    toFix: z.number().int(),
    lastLoadedAt: z.string().datetime().nullable(),
  })
  .strict();
export type SetupListProgress = z.infer<typeof setupListProgressSchema>;

export const setupWorkbookProgressSchema = z
  .object({
    /**
     * Rows done over rows setup needs, 0 to 100 (ADR 0361 rule 6). Null when it cannot be known: a new company has not
     * given both totals, or the company is in use and is not being set up (rule 7).
     */
    percent: z.number().int().min(0).max(100).nullable(),
    /** The company is already in use (it holds real tickets): the page says it is live and lists real gaps only. */
    inUse: z.boolean(),
    /** Every must-have list complete and no row left to fix; always true for a company in use. */
    ready: z.boolean(),
    targets: setupTargetsSchema.nullable(),
    lists: z.array(setupListProgressSchema),
  })
  .strict();
export type SetupWorkbookProgress = z.infer<typeof setupWorkbookProgressSchema>;
