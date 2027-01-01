import {
  glossaryReplySchema,
  listItemReplySchema,
  type GlossaryReply,
  type ListItemReply,
} from '@uptimo/shared/plant-settings';
import type { CrudChoice, CrudCtx, CrudSpec, LabelKey } from '../../../patterns/crud-spec.js';

/** The plant settings lists (ticket 23): each one is a `CrudPage` config over `/settings/lists/<name>`. */

export type ListsPage =
  | 'wait_reason'
  | 'work_type'
  | 'quick_problem'
  | 'breakdown_category'
  | 'lockout_step'
  | 'failure_code'
  | 'location'
  | 'cell'
  | 'machine_category'
  | 'machine_capacity'
  | 'task_category';
type Flag = 'isVendor' | 'pausesSla' | 'needsLockout';

const FLAG: Record<Flag, { labelKey: LabelKey; wordKey: LabelKey; only: string }> = {
  pausesSla: {
    labelKey: 'lists.field.pausesSla',
    wordKey: 'lists.pausesSla',
    only: 'Only a wait reason stops the SLA clock.',
  },
  isVendor: {
    labelKey: 'lists.field.vendor',
    wordKey: 'lists.vendor',
    only: 'Only a wait reason can wait on a vendor.',
  },
  needsLockout: {
    labelKey: 'lists.field.needsLockout',
    wordKey: 'lists.lockout',
    only: 'Only a work type or a breakdown category needs lockout (slice 8).',
  },
};
const ALL_FLAGS: readonly Flag[] = ['isVendor', 'pausesSla', 'needsLockout'];

const yesNo = (c: CrudCtx): CrudChoice[] => [
  { value: 'true', label: c.t('lists.flag.yes') },
  { value: 'false', label: c.t('lists.flag.no') },
];

export const flagsOf = (row: ListItemReply, c: CrudCtx, flags: readonly Flag[]): string =>
  flags
    .filter((flag) => row[flag])
    .map((flag) => c.t(FLAG[flag].wordKey))
    .join(' · ');

const SEGMENTS = { key: 'segments', path: '/api/v1/segments' };
type SegmentRow = { id: string; code: string; name: string };
const segmentRows = (c: CrudCtx) => (c.lookups.segments ?? []) as SegmentRow[];
/** A category's register: the segment's code is what the tag keeps, its name what the reader sees. */
const registerChoices = (c: CrudCtx): CrudChoice[] =>
  segmentRows(c).map((s) => ({ value: s.code, label: s.name }));
const registerOf = (row: ListItemReply, c: CrudCtx): string =>
  segmentRows(c).find((s) => s.code.toLowerCase() === row.tag?.toLowerCase())?.name ??
  row.tag ??
  '';

/** The old codes a failure-code row folds onto itself, as the one comma-separated line the form edits. */
const aliasesOf = (row: ListItemReply): string => (row.aliases ?? []).join(', ');

type ListSpecInput = {
  page: ListsPage;
  flags: readonly Flag[];
  titleKey: LabelKey;
  addKey: LabelKey;
  emptyKey: LabelKey;
  /** The failure codes are the one list that edits `aliases`; every other list hides the key (ticket 47). */
  aliases?: boolean;
  /** Machine categories (row 36): the tag is the register the category belongs to, picked from the plant's segments. */
  register?: boolean;
  /** No Flags column: a list that never has flags, like the task categories (ADR 0450). */
  plain?: boolean;
};

/** The keys a list's form leaves unseen: translations, and the tag, aliases and flags this list does not use. */
function hiddenOf(p: ListSpecInput): Record<string, string> {
  return {
    labelGu: 'Ticket 24 enters translations on the translation screen.',
    labelHi: 'Ticket 24 enters translations on the translation screen.',
    ...(p.register
      ? {}
      : { tag: 'A short tag for floor chips; the approved frames do not show it.' }),
    // Ticket 47's old codes are entered on the failure-code screen; every other list leaves the key unseen.
    ...(p.aliases
      ? {}
      : { aliases: 'Old codes of the failure-code list, edited on that screen (ticket 47).' }),
    ...Object.fromEntries(
      ALL_FLAGS.filter((flag) => !p.flags.includes(flag)).map((flag) => [flag, FLAG[flag].only]),
    ),
  };
}

/** The fields only some lists edit: a failure code's old codes, a machine category's register. */
function extraFields(p: ListSpecInput) {
  return [
    ...(p.aliases ? [{ name: 'aliases', labelKey: 'lists.field.aliases' as const }] : []),
    ...(p.register
      ? [
          {
            name: 'tag',
            labelKey: 'lists.field.register' as const,
            required: true,
            kind: 'choice' as const,
            choices: registerChoices,
          },
        ]
      : []),
  ];
}

/** What a row says under its label: a failure code's old codes, a category's register, else its flags. */
function lookOf(p: ListSpecInput): CrudSpec<ListItemReply>['look'] {
  if (p.aliases) return (row) => ({ title: row.label, sub: aliasesOf(row) });
  // A category's register has its own column; under the label too, every row printed it twice (live demo, 23 Dec).
  if (p.register) return (row) => ({ title: row.label });
  return (row, c) => ({ title: row.label, sub: flagsOf(row, c, p.flags) });
}

function listSpec(p: ListSpecInput): CrudSpec<ListItemReply> {
  return {
    key: `list-${p.page}`,
    path: `/api/v1/settings/lists/${p.page}`,
    // The desk and the board read these labels from the cached config: a rename must refresh it.
    invalidates: ['config'],
    schema: listItemReplySchema,
    titleKey: p.titleKey,
    addKey: p.addKey,
    emptyKey: p.emptyKey,
    footnoteKey: 'plant.audit',
    hidden: hiddenOf(p),
    ...(p.aliases ? { note: (_values, _row, c) => c.t('lists.aliases.hint') } : {}),
    ...(p.register ? { lookups: { segments: SEGMENTS } } : {}),
    fields: [
      { name: 'label', labelKey: 'lists.field.label', required: true },
      { name: 'code', labelKey: 'lists.field.code', required: true, addOnly: true },
      { name: 'sort', labelKey: 'lists.field.sort' },
      ...extraFields(p),
      ...p.flags.map((flag) => ({
        name: flag,
        labelKey: FLAG[flag].labelKey,
        kind: 'choice' as const,
        choices: yesNo,
      })),
    ],
    // The row reads its label, with the old codes under it, so a switched-off code's aliases stay visible.
    look: lookOf(p),
    columns: p.plain
      ? []
      : [
          p.register
            ? { labelKey: 'lists.field.register', cell: registerOf }
            : {
                labelKey: 'lists.flags',
                cell: (row, c) => flagsOf(row, c, p.flags) || c.t('lists.noFlags'),
              },
        ],
    search: {
      labelKey: 'lists.search',
      text: (row) => `${row.label} ${row.code} ${p.aliases ? aliasesOf(row) : ''}`,
    },
  };
}

export interface ListsPageSpec {
  page: ListsPage;
  titleKey: LabelKey;
  subKey: LabelKey;
  spec: CrudSpec<ListItemReply>;
}

type Stem =
  | 'waitReason'
  | 'workType'
  | 'quickProblem'
  | 'breakdownCategory'
  | 'lockoutStep'
  | 'failureCode'
  | 'location'
  | 'cell'
  | 'machineCategory'
  | 'machineCapacity'
  | 'taskCategory';

/** A list's page: its catalogue keys all follow `lists.<stem>.*`, so each list is named once. */
const listPage = (
  page: ListsPage,
  stem: Stem,
  flags: readonly Flag[],
  {
    aliases = false,
    register = false,
    plain = false,
  }: { aliases?: boolean; register?: boolean; plain?: boolean } = {},
): ListsPageSpec => ({
  page,
  titleKey: `lists.${stem}.title`,
  subKey: `lists.menu.${stem}.sub`,
  spec: listSpec({
    page,
    flags,
    titleKey: `lists.${stem}.title`,
    addKey: `lists.${stem}.add`,
    emptyKey: `lists.${stem}.empty`,
    aliases,
    register,
    plain,
  }),
});

/** One entry is a menu row, a route (`/settings/lists?list=`) and a settings screen. */
export const LIST_PAGES: readonly ListsPageSpec[] = [
  listPage('wait_reason', 'waitReason', ['pausesSla', 'isVendor']),
  listPage('work_type', 'workType', ['needsLockout']),
  listPage('quick_problem', 'quickProblem', []),
  listPage('breakdown_category', 'breakdownCategory', ['needsLockout']),
  // The four starting steps are seeded by the server; this is the list the head edits them on.
  listPage('lockout_step', 'lockoutStep', []),
  // The close's one code (ticket 47): seeded from the plant's own codes, its old codes editable here.
  listPage('failure_code', 'failureCode', [], { aliases: true }),
  // Bhaven's review row 36 (22 Dec): the factory setup Add machine picks from, entered once here.
  listPage('location', 'location', []),
  listPage('cell', 'cell', []),
  listPage('machine_category', 'machineCategory', [], { register: true }),
  listPage('machine_capacity', 'machineCapacity', []),
  // Plant tasks (ADR 0450): the kinds New task offers (Kaizen, Tooling, Cleaning, 5S, Safety).
  listPage('task_category', 'taskCategory', [], { plain: true }),
];

/** The hub's rows, from the one page config: a list added there appears with no screen code. */
export const listMenu = (
  pages: readonly { page: string; titleKey: LabelKey; subKey: LabelKey }[],
): { to: string; titleKey: LabelKey; subKey: LabelKey }[] =>
  pages.map(({ page, titleKey, subKey }) => ({
    to: `/settings/lists?list=${page}`,
    titleKey,
    subKey,
  }));

export const DIRECTION: Record<GlossaryReply['direction'], LabelKey> = {
  gu: 'lists.glossary.direction.gu',
  'gu-Latn': 'lists.glossary.direction.gu-Latn',
  en: 'lists.glossary.direction.en',
};

export const glossarySpec: CrudSpec<GlossaryReply> = {
  key: 'glossary',
  path: '/api/v1/settings/glossary',
  schema: glossaryReplySchema,
  titleKey: 'lists.glossary.title',
  addKey: 'lists.glossary.add',
  emptyKey: 'lists.glossary.empty',
  introKey: 'lists.glossary.intro',
  footnoteKey: 'plant.audit',
  fields: [
    { name: 'source', labelKey: 'lists.glossary.source', required: true },
    { name: 'english', labelKey: 'lists.glossary.english', required: true },
    {
      name: 'direction',
      labelKey: 'lists.glossary.direction',
      kind: 'choice',
      choices: (c) =>
        (['gu', 'gu-Latn', 'en'] as const).map((value) => ({
          value,
          label: c.t(DIRECTION[value]),
        })),
    },
  ],
  // Their word / Our word / Written in: the table reads the three as columns, not as a sub line.
  look: (row) => ({ title: row.source }),
  columns: [
    { labelKey: 'lists.glossary.column', cell: (row) => row.english },
    { labelKey: 'lists.glossary.direction', cell: (row, c) => c.t(DIRECTION[row.direction]) },
  ],
  search: { labelKey: 'lists.glossary.source', text: (row) => `${row.source} ${row.english}` },
};
