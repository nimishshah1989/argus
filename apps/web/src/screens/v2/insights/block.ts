import type { Basis } from '@uptimo/domain/insights';
import { fill } from '../../../i18n/fill.js';
import type { Cell, TableModel } from '../../../ui/v2/domain/engine-table.js';
import type { EntityChipProps } from '../../../ui/v2/entity-chip.js';
import { readable } from '../../../ui/v2/format.js';
import { dmy } from '../../analytics/action-center.js';
import { commonWords, tableWords } from '../figures/words.js';
import type { Translate } from '../figures/read.js';

/**
 * One insight of `GET /analytics/insights` (docs/plan/insights.md, ADR 0077) as a block on its question page: a title
 * that states the finding, one plain sentence, and its rows for a closed "Show the numbers" fold. An insight with
 * nothing to say (`quiet`) or with too few rows to judge (`thin`) is one grey line and never a number it did not count.
 */
export const INSIGHT_KEYS = [
  'downtime-split',
  'waits',
  'first-fix',
  'response-hours',
  'reliability-advice',
  'coverage',
  'pm-effect',
  'failure-modes',
  'pm-drift',
  'changes',
  'cover-claims',
  'handover',
  'data-health',
] as const;
export type InsightKey = (typeof INSIGHT_KEYS)[number];

export type InsightBlock =
  | { key: InsightKey; state: 'finding'; title: string; sentence: string; table: TableModel }
  | { key: InsightKey; state: 'quiet' | 'thin'; line: string };

/** The question pages that print insights, and which insights each prints, in order (ADR 0077). */
export const PAGE_INSIGHTS = {
  explorer: ['downtime-split', 'waits', 'first-fix', 'response-hours', 'failure-modes', 'handover'],
  register: ['reliability-advice', 'changes', 'cover-claims', 'pm-drift'],
  manpower: ['coverage', 'pm-effect'],
  checklist: ['data-health'],
} as const satisfies Record<string, readonly InsightKey[]>;
export type InsightPage = keyof typeof PAGE_INSIGHTS;

const name = (key: InsightKey, t: Translate) => t(`v2in.name.${key}`);

/** Too few rows to judge: says how many there are and how many it needs. */
export const thin = (key: InsightKey, basis: Basis, t: Translate): InsightBlock => ({
  key,
  state: 'thin',
  line: fill(t('v2in.thin'), { name: name(key, t), rows: basis.rows, needed: basis.needed }),
});

/** Nothing to say: the insight's own quiet line, after its name. */
export const quiet = (
  key: InsightKey,
  t: Translate,
  values: Record<string, string | number> = {},
  line = 'quiet',
): InsightBlock => ({
  key,
  state: 'quiet',
  line: fill(t('v2in.quietLine'), {
    name: name(key, t),
    text: fill(t(`v2in.${key}.${line}`), values),
  }),
});

type Column = { label: string; numeric?: boolean };

/** A finding: its title, its sentence and its rows, as the kit's engine table under the fold. */
export function finding(
  key: InsightKey,
  t: Translate,
  parts: {
    title: string;
    sentence: string;
    columns: Column[];
    rows: Cell[][];
    chips?: TableModel['chips'];
  },
): InsightBlock {
  const title = name(key, t);
  return {
    key,
    state: 'finding',
    title: parts.title,
    sentence: parts.sentence,
    table: {
      id: `insight-${key}`,
      title,
      header: parts.columns.map((c) => ({ label: c.label, numeric: c.numeric ?? false })),
      rows: parts.rows,
      chips: parts.chips ?? [],
      words: tableWords(commonWords(t), title, parts.rows.length),
    },
  };
}

/** Column headings from catalogue keys; a key ending in `#` is numeric. */
export const columns = (t: Translate, keys: readonly string[]): Column[] =>
  keys.map((key) =>
    key.endsWith('#') ? { label: t(key.slice(0, -1)), numeric: true } : { label: t(key) },
  );

export const text = (value: string): Cell => ({ text: value, sort: value });
export const num = (value: number, printed?: string): Cell => ({
  text: printed ?? readable(value),
  sort: value,
});
/** A number that may be unknown: a dash, sorted last. */
export const maybe = (value: number | null, printed?: (v: number) => string): Cell =>
  value === null ? { text: '—', sort: -1 } : num(value, printed?.(value));
export const day = (iso: string): Cell => ({ text: dmy(iso) || iso, sort: iso });
export const chip = (props: EntityChipProps): Cell => ({
  text: props.label,
  sort: props.label,
  chip: props,
});

/** A share 0..1 as a whole percent. */
export const pct = (share: number): string => `${Math.round(share * 100)}%`;
export const hours = (value: number): string => readable(value);
export { dmy };
