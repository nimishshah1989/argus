import type { LabelKey } from '../../patterns/crud-spec.js';

/** The company screen's config (ticket 23): each field is one setting key, or one switch in `features`. */

export interface SettingRow {
  key: string;
  value: unknown;
}

export interface CompanyField {
  /** The form's id: the setting key, or `features:<name>` for one switch inside the record. */
  id: string;
  key: string;
  /** Set on a feature switch: its name inside the `features` record. */
  feature?: string;
  kind: 'text' | 'choice' | 'flag';
  labelKey: LabelKey;
  helpKey?: LabelKey;
  required?: boolean;
  choices?: readonly { value: string; labelKey: LabelKey }[];
}

export type CompanyValues = Record<string, string>;
export interface CompanyChange {
  key: string;
  value: unknown;
}

const FEATURES = ['general', 'pause', 'floorLive', 'plateReading'] as const;
/** Switches that are on until the company turns them off (ADR 0382): absent reads as on. */
const ON_UNLESS_OFF: ReadonlySet<string> = new Set(['plateReading']);
const flagOn = (feature: string, value: unknown): boolean =>
  ON_UNLESS_OFF.has(feature) ? value !== false : value === true;

export const COMPANY_FIELDS: readonly CompanyField[] = [
  {
    id: 'company.name',
    key: 'company.name',
    kind: 'text',
    labelKey: 'company.name',
    helpKey: 'company.name.help',
    required: true,
  },
  {
    id: 'company.language',
    key: 'company.language',
    kind: 'choice',
    labelKey: 'company.language',
    helpKey: 'company.language.help',
    choices: [
      { value: 'en', labelKey: 'company.language.en' },
      { value: 'gu', labelKey: 'company.language.gu' },
      { value: 'hi', labelKey: 'company.language.hi' },
    ],
  },
  {
    id: 'speech.language',
    key: 'speech.language',
    kind: 'choice',
    labelKey: 'speak.plantLanguage',
    helpKey: 'speak.plantLanguage.help',
    choices: [
      { value: 'gu-IN', labelKey: 'speak.lang.gu-IN' },
      { value: 'hi-IN', labelKey: 'speak.lang.hi-IN' },
      { value: 'en-IN', labelKey: 'speak.lang.en-IN' },
    ],
  },
  {
    id: 'company.timeZone',
    key: 'company.timeZone',
    kind: 'text',
    labelKey: 'company.timeZone',
    helpKey: 'company.timeZone.help',
    required: true,
  },
  ...FEATURES.map((feature): CompanyField => ({
    id: `features:${feature}`,
    key: 'features',
    feature,
    kind: 'flag',
    labelKey: `company.feature.${feature}`,
    helpKey: `company.feature.${feature}.help`,
  })),
];

/** The page's two groups, from the one config: a field added there appears with no screen code. */
export const companySections = (
  fields: readonly CompanyField[],
): { titleKey: LabelKey; fields: readonly CompanyField[] }[] => [
  { titleKey: 'company.details', fields: fields.filter((field) => field.kind !== 'flag') },
  { titleKey: 'company.features', fields: fields.filter((field) => field.kind === 'flag') },
];

/** The stored `features` record, unknown keys and all: the server keeps an open record the screen does not own. */
export function storedFeatures(rows: readonly SettingRow[]): Record<string, unknown> {
  const value = rows.find((row) => row.key === 'features')?.value;
  return typeof value === 'object' && value !== null
    ? { ...(value as Record<string, unknown>) }
    : {};
}

/** The rows of `GET /settings` as the form's values. */
export function companyValues(rows: readonly SettingRow[]): CompanyValues {
  const stored = (key: string) => rows.find((row) => row.key === key)?.value;
  const features = storedFeatures(rows);
  return Object.fromEntries(
    COMPANY_FIELDS.map((field) => [
      field.id,
      field.feature
        ? String(flagOn(field.feature, features[field.feature]))
        : String(stored(field.key) ?? ''),
    ]),
  );
}

/** One PUT per changed detail, and the whole `features` record once when any switch moved. */
export function companyChanges(
  original: CompanyValues,
  draft: CompanyValues,
  stored: Record<string, unknown>,
): CompanyChange[] {
  const changes: CompanyChange[] = [];
  for (const field of COMPANY_FIELDS) {
    if (field.kind === 'flag') continue;
    const before = original[field.id] ?? '';
    const after = draft[field.id] ?? before;
    if (before !== after) changes.push({ key: field.key, value: after });
  }
  const flags = COMPANY_FIELDS.filter((field) => field.kind === 'flag');
  if (flags.some((field) => (original[field.id] ?? '') !== (draft[field.id] ?? ''))) {
    changes.push({
      key: 'features',
      // The server owns keys this screen does not show (a login's temporary password): keep them under the switches.
      value: {
        ...stored,
        ...Object.fromEntries(flags.map((field) => [field.feature!, draft[field.id] === 'true'])),
      },
    });
  }
  return changes;
}
