import { PM_MEASUREMENT_LABELS, type PmChecklistItem } from '@uptimo/shared/pm';

/**
 * The plant's PM report form, per machine type (ADR 0097). The source is the reference tool of the plant
 * (v0.9.0, read on 14 Dec 2026). That tool does not hold the form itself: the form is a printed PDF whose QR code
 * the tool reads back. What it holds, in the four PM reports uploaded so far, is how many numbered points each
 * type's form has and which measurements are taken at which point, all in millimetres. So:
 *
 * - a tick point has no text here (the phone shows "Point N"); the texts go in when the form itself is on file;
 * - no reading has limits and no point is mandatory, because the tool states neither. Nothing was made up.
 *
 * A machine type that has no uploaded report is not listed. The importer writes these through the plant
 * module's `upsertCategoryChecklists`.
 */

export interface CategoryPmChecklist {
  /** The machine type, spelled as the machine master's category spells it. */
  category: string;
  items: PmChecklistItem[];
}

/** The numbered points of a form: one tick each, `1` to `count`. */
function ticks(count: number): PmChecklistItem[] {
  return Array.from({ length: count }, (_, index) => ({
    id: String(index + 1),
    kind: 'tick' as const,
    point: index + 1,
  }));
}

/** The measurements of one point, keyed `<point>.<metric>` as the tool's reports key them. */
function readings(point: number, metrics: readonly string[]): PmChecklistItem[] {
  return metrics.map((metric) => {
    const label = PM_MEASUREMENT_LABELS[metric];
    if (!label) throw new Error(`pm-checklists: unknown measurement ${metric}`);
    return { id: `${point}.${metric}`, kind: 'reading' as const, point, metric, label, unit: 'mm' };
  });
}

export const PM_CHECKLISTS: readonly CategoryPmChecklist[] = [
  {
    category: 'Turning Center',
    items: [
      ...ticks(26),
      ...readings(27, ['bx', 'bz']),
      ...readings(28, ['tx', 'tz']),
      ...readings(29, ['sr', 'tc']),
    ],
  },
  {
    category: 'Vertical Machining Center',
    items: [
      ...ticks(38),
      ...readings(39, ['bx', 'by', 'bz']),
      ...readings(40, ['txz', 'tyz', 'txy']),
      ...readings(41, ['rb']),
      ...readings(42, ['sr', 'rr']),
    ],
  },
  {
    category: 'Vertical Turning Lathe',
    items: [
      ...ticks(26),
      ...readings(27, ['bx', 'bz']),
      ...readings(28, ['txz', 'tyz']),
      ...readings(29, ['cr']),
    ],
  },
];
