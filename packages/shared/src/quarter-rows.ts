/**
 * The annual report's "Month by month" with a total line after each quarter's months (Nimish, 23 Dec 2026; ADR 0323).
 * The line copies the report's own "Quarter by quarter" row for that quarter, so the two can never disagree, and its
 * rates (MTTR, BD %, availability) are the quarter's, worked out from its own totals by the engine, never an average
 * of three monthly rates. The engine's tables stay as the old software's answer key has them; the screen and the PDF
 * both draw the month table through this one function.
 */

export interface TextTable {
  title: string;
  header: readonly string[];
  rows: readonly (readonly string[])[];
  rowCount?: number;
}

export const MONTH_TABLE = 'Month by month';
export const QUARTER_TABLE = 'Quarter by quarter';

const NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const DASH = '—';

/** A quarter line's label: `Q1 total`, or `Q4 total (to date)` for a quarter the run date cuts. */
export const QUARTER_LINE = /^Q[1-4] total\b/;

const monthOf = (label: string): number =>
  NAMES.findIndex((name) => label.trim().startsWith(name)) + 1;

/** Columns that add up: the quarter line shows the sum of its months' printed cells, so a reader can tie it by hand. */
const ADDS = new Set(['Breakdowns', 'Downtime hrs', 'PM hrs']);

const numberOf = (cell: string | undefined): number | null => {
  const found = /^-?\d[\d,]*(?:\.\d+)?/.exec((cell ?? '').trim());
  return found ? Number(found[0].replaceAll(',', '')) : null;
};

function sumOf(cells: readonly (string | undefined)[], decimals: number): string {
  const values = cells.map(numberOf).filter((value): value is number => value !== null);
  if (values.length === 0) return DASH;
  const total = values.reduce((sum, value) => sum + value, 0);
  // The engine's own number format (en-IN), so a line reads like the months above it.
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(total);
}

const decimalsOf = (cells: readonly (string | undefined)[]): number =>
  Math.max(0, ...cells.map((cell) => /\.(\d+)/.exec(cell ?? '')?.[1]?.length ?? 0));

/**
 * One quarter's line under the month table: counts and hours are its months added, and the rates (MTTR, BD %,
 * availability) are the "Quarter by quarter" row's, worked out from the quarter's own totals. "vs prior month" has
 * no quarter reading.
 */
function lineOf(
  months: TextTable,
  quarters: TextTable,
  row: readonly string[],
  own: readonly (readonly string[])[],
): string[] {
  const found = /^Q([1-4])(.*)$/.exec((row[0] ?? '').trim());
  const label = found ? `Q${found[1]} total${found[2] ?? ''}` : (row[0] ?? '');
  return months.header.map((head, column) => {
    if (column === 0) return label;
    if (ADDS.has(head)) {
      const cells = own.map((month) => month[column]);
      return sumOf(cells, decimalsOf(cells));
    }
    const from = quarters.header.indexOf(head);
    return from < 0 ? DASH : (row[from] ?? DASH);
  });
}

/** The month table with each quarter's total line after its last month; any other table as it was. */
export function withQuarterLines(months: TextTable, quarters: TextTable | undefined): TextTable {
  if (months.title !== MONTH_TABLE || !quarters || quarters.rows.length === 0) return months;
  const quarterOf = (row: readonly string[] | undefined) => Math.ceil(monthOf(row?.[0] ?? '') / 3);
  const rowFor = new Map(
    quarters.rows.flatMap((row) => {
      const q = /^Q([1-4])/.exec((row[0] ?? '').trim());
      return q ? [[Number(q[1]), row] as const] : [];
    }),
  );
  const rows = months.rows.flatMap((row, index) => {
    const quarter = quarterOf(row);
    const closes = quarter > 0 && quarterOf(months.rows[index + 1]) !== quarter;
    const given = closes ? rowFor.get(quarter) : undefined;
    if (!given) return [row];
    const own = months.rows.filter((month) => quarterOf(month) === quarter);
    return [row, lineOf(months, quarters, given, own)];
  });
  return { ...months, rows, ...(months.rowCount === undefined ? {} : { rowCount: rows.length }) };
}

/** A page's tables with the month table drawn with its quarter lines. */
export function withQuarterLinesIn<T extends TextTable>(tables: readonly T[]): T[] {
  const quarters = tables.find((table) => table.title === QUARTER_TABLE);
  return tables.map((table) => withQuarterLines(table, quarters) as T);
}
