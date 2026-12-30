import type { TFunction } from 'i18next';
import type { Sheet } from '@uptimo/shared/xlsx';
import type { ChartSpec } from '../../../ui/chart/chart-spec.js';
import type { Drill } from '../../../ui/v2/drill.js';
import type { FigureData } from '../../../ui/v2/figure-tile.js';
import type { PrintedCell, PrintedTable } from '../../../ui/v2/domain/printed-table.js';
import { machineChip } from '../printed-page/printed.js';
import { bareCell } from '../cell-name.js';
import { plantDay } from '../../../ui/v2/format.js';

/** One drill-down as the page draws it: what it is, how it is counted, its figures, charts, tables and one Excel. */
export interface DrillPage {
  title: string;
  desc: string;
  note: string;
  kpis: FigureData[];
  charts: { spec: ChartSpec; sub: string; aria: string; drill?: Drill }[];
  tables: PrintedTable[];
  /** The old tool's "Export to Excel": its sheet "Data" (title line, header, rows). */
  sheet: Sheet;
  file: string;
}

/** A number as the old tool printed it: grouped the Indian way, `places` decimals. */
export const num = (value: number, places = 2): string =>
  value.toLocaleString('en-IN', { minimumFractionDigits: places, maximumFractionDigits: places });

/** A share as a percent with two decimals. */
export const pct = (share: number): string => `${(share * 100).toFixed(2)}%`;

/** Two decimals, for Excel and sorting: the file keeps the value, never the grouping. */
export const r2 = (value: number): number => Math.round(value * 100) / 100;

const NO_CELL = '—';

/** A cell key as the old tool named it ("Cell 3"), the word said once whatever the name holds. */
export function cellLabel(cell: string, t: TFunction): string {
  if (cell === '' || cell === NO_CELL) return t('todayDrill.noCell');
  return t('todayDrill.cell', { cell: bareCell(cell) });
}

export const textCell = (text: string, sort: number | string = text): PrintedCell => ({
  text: text === '' ? '—' : text,
  sort,
  chips: [],
});

export const numCell = (value: number, places = 2): PrintedCell => ({
  text: num(value, places),
  sort: value,
  chips: [],
});

export const pctCell = (share: number): PrintedCell => ({
  text: pct(share),
  sort: share,
  chips: [],
});

/** A machine code as the chip that opens its page. */
export const machineCell = (code: string): PrintedCell =>
  code === '' ? textCell('') : { text: code, sort: code, chips: [machineChip(code)] };

/** `26-10-2026` from `2026-10-26`, as the old tool's tables print a day. */
export const dmy = (iso: string): string => {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}-${m}-${y}` : iso;
};

/** A plant date as every table prints it ("24-Mar-2026"); it still sorts by the ISO day. */
export const dateCell = (iso: string): PrintedCell => ({
  text: plantDay(iso),
  sort: iso,
  chips: [],
});

/** A table from header labels (numeric where the column holds numbers) and its rows. */
export function table(
  title: string,
  header: readonly (readonly [string, boolean])[],
  rows: PrintedCell[][],
  note?: string,
): PrintedTable {
  return {
    title,
    header: header.map(([label, numeric]) => ({ label, numeric })),
    rows,
    chips: [],
    ...(note ? { note } : {}),
  };
}

/** A figure tile: label, value and its quiet line. */
export const kpi = (id: string, label: string, value: string, sub: string): FigureData => ({
  id,
  label,
  value,
  sub,
});

/** The Excel sheet the old tool exported: the title, a blank line, the header, the rows. */
export function sheetOf(title: string, header: string[], rows: (string | number)[][]): Sheet {
  return { name: 'Data', rows: [[title], [], header, ...rows] };
}
export { plantDay };
