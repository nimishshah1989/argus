import type { PrintedPageModel } from '../printed-page/page-model.js';

/**
 * The old tool's own analytics pages, one per item of the Breakdown explorer's second row (Bhaven's review rows
 * 59–62). The explorer already holds every table and chart of the old a1, a2 and a3 in "All the numbers"; an item
 * shows its page's part of them open, at the top. a2 becomes two items, Category analysis and Cell analysis; a3 has
 * four views (by category, by cell, by age, by machine). Nothing is dropped: a table or chart no view claims shows in
 * every view of its page.
 */
export type CcPart = 'category' | 'cell';
export const CC_PARTS: readonly CcPart[] = ['category', 'cell'];
export type MttrView = 'category' | 'cell' | 'age' | 'machine';
export const MTTR_VIEWS: readonly MttrView[] = ['category', 'cell', 'age', 'machine'];

/** The address parameters: `part` picks Category or Cell analysis, `table` the MTTR view. */
export const PART_PARAM = 'part';
export const VIEW_PARAM = 'table';

const CC_RULES: Record<CcPart, RegExp> = { category: /categor/i, cell: /\bcell/i };
const MTTR_RULES: Record<MttrView, RegExp> = {
  category: /categor/i,
  cell: /\bcell/i,
  age: /\bage\b/i,
  machine: /individual machine|machine-level|by machine$/i,
};

type Titled = { title: string };

function pick<K extends string>(
  model: PrintedPageModel,
  rules: Record<K, RegExp>,
  key: K,
): PrintedPageModel {
  const own = rules[key];
  const all = Object.values<RegExp>(rules);
  // Claimed by this view, or by no view at all (then it belongs to every view).
  const keep = (title: string) => own.test(title) || !all.some((rule) => rule.test(title));
  const keepOf = <T extends Titled>(item: T) => keep(item.title);
  return {
    ...model,
    charts: model.charts.filter((chart) => keep(chart.spec.title)),
    tables: model.tables.filter(keepOf),
  };
}

export const ccPart = (model: PrintedPageModel, part: CcPart): PrintedPageModel =>
  pick(model, CC_RULES, part);
export const mttrView = (model: PrintedPageModel, view: MttrView): PrintedPageModel =>
  pick(model, MTTR_RULES, view);

export const asCcPart = (raw: string | null): CcPart =>
  CC_PARTS.includes(raw as CcPart) ? (raw as CcPart) : 'category';
export const asMttrView = (raw: string | null): MttrView =>
  MTTR_VIEWS.includes(raw as MttrView) ? (raw as MttrView) : 'category';
