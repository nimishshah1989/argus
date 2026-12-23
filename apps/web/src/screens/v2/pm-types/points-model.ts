import type { PmChecklistItem } from '@uptimo/shared';
import { PM_READING_UNITS, type PmReadingUnit } from '@uptimo/shared/pm-checklist-item';

/**
 * The points of a PM as its form edits them (ADR 0278, second addendum): things to tick and measurements with their
 * limits, in one list. Pure. A point that was there before keeps its id, its section and the number it shares with
 * others, so a job being filled in and the plant's own form stay as they are.
 */
export interface PointDraft {
  key: string;
  /** The stored point this row edits; null for a new one. */
  from: PmChecklistItem | null;
  kind: PmChecklistItem['kind'];
  label: string;
  mandatory: boolean;
  unit: PmReadingUnit;
  min: string;
  max: string;
}

const text = (value: number | undefined): string => (value === undefined ? '' : String(value));

export const pointDraft = (item: PmChecklistItem): PointDraft => ({
  key: item.id,
  from: item,
  kind: item.kind,
  label: item.label ?? '',
  mandatory: item.mandatory === true,
  unit: item.kind === 'reading' ? item.unit : PM_READING_UNITS[0],
  min: item.kind === 'reading' ? text(item.min) : '',
  max: item.kind === 'reading' ? text(item.max) : '',
});

/** A new row; `keys` are those in use, so its key (and the id it is stored under) is a fresh one. */
export function newPoint(
  kind: PointDraft['kind'],
  keys: readonly string[],
  label = '',
): PointDraft {
  let n = 1;
  while (keys.includes(`p${n}`)) n += 1;
  const row = { key: `p${n}`, from: null, kind, label, mandatory: false };
  return { ...row, unit: PM_READING_UNITS[0], min: '', max: '' };
}

/** Lines pasted into a point: the first goes into it, each of the others becomes a point of its own below. */
export function pasteLines(
  points: readonly PointDraft[],
  at: string,
  pasted: string,
): PointDraft[] | null {
  const lines = pasted
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const i = points.findIndex((point) => point.key === at);
  if (lines.length < 2 || i < 0) return null;
  const rows = points.map((point, n) =>
    n === i ? { ...point, label: `${point.label}${lines[0]}` } : point,
  );
  const keys = rows.map((point) => point.key);
  const added = lines.slice(1).map((line) => {
    const row = newPoint('tick', keys, line);
    keys.push(row.key);
    return row;
  });
  return [...rows.slice(0, i + 1), ...added, ...rows.slice(i + 1)];
}

const limit = (value: string): number | undefined | null => {
  if (value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const isBlank = (point: PointDraft): boolean =>
  point.label.trim() === '' && point.kind === 'tick' && !(point.from && !point.from.label);

export type PointNeed = 'reading' | 'limits' | 'shorter';

/** What the points still need before they can be saved. */
export function pointNeed(points: readonly PointDraft[]): PointNeed | null {
  for (const point of points) {
    if (point.label.trim().length > (point.kind === 'tick' ? 200 : 120)) return 'shorter';
    if (point.kind === 'tick') continue;
    if (point.label.trim() === '') return 'reading';
    const [min, max] = [limit(point.min), limit(point.max)];
    if (min === null || max === null || (min ?? -Infinity) > (max ?? Infinity)) return 'limits';
  }
  return null;
}

function itemOf(point: PointDraft, number: number): PmChecklistItem {
  const label = point.label.trim();
  const { section } = point.from ?? {};
  const common = {
    id: point.key,
    point: number,
    ...(point.mandatory ? { mandatory: true } : {}),
    ...(section ? { section } : {}),
  };
  if (point.kind === 'tick') return { ...common, kind: 'tick', ...(label ? { label } : {}) };
  const [min, max] = [limit(point.min), limit(point.max)];
  return {
    ...common,
    kind: 'reading',
    metric: point.from?.kind === 'reading' ? point.from.metric : 'value',
    label,
    unit: point.unit,
    ...(typeof min === 'number' ? { min } : {}),
    ...(typeof max === 'number' ? { max } : {}),
  };
}

/** The checklist the rows stand for: blank rows left out, and the numbers closed up in the order they are listed. */
export function checklistOf(points: readonly PointDraft[]): PmChecklistItem[] {
  const numbers = new Map<string, number>();
  return points
    .filter((point) => !isBlank(point))
    .map((point) => {
      // points of the plant's form that share a number (one measured on X, Y and Z) go on sharing it
      const shared = point.from ? `was ${point.from.point}` : point.key;
      const number = numbers.get(shared) ?? numbers.size + 1;
      numbers.set(shared, number);
      return itemOf(point, number);
    });
}
