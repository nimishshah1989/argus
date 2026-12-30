import type {
  PrintedCell,
  PrintedChip,
  PrintedTable,
} from '../../../ui/v2/domain/printed-table.js';
export type { PrintedCell, PrintedChip, PrintedTable };
import { isLabelHead, lookOfHeader } from '../../../ui/v2/table-look.js';
import type { PageTable } from '../../analytics/page-content.js';
import { groupedText } from '../grouped.js';
import { cellChip, dayValue, machineChip, numberValue, personChips, shortDate } from './printed.js';

const NUMBER = /^-?[\d,]+(\.\d+)?%?$/;
/** A rupee amount as the engine prints it ("₹ 1.84 cr", "₹ 61.43 lakh", "₹ 12,400"): a number, right-aligned like the rest. */
const MONEY = /^₹\s?-?[\d,]+(\.\d+)?(?:\s?(cr|lakh|k))?$/i;
const SCALE: Record<string, number> = { cr: 1e7, lakh: 1e5, k: 1e3 };
/** The rupees a printed amount stands for, so "₹ 1.84 cr" sorts above "₹ 61.43 lakh". */
const rupees = (printed: string): number => {
  const unit = MONEY.exec(printed)?.[2]?.toLowerCase();
  return numberValue(printed) * (unit ? (SCALE[unit] ?? 1) : 1);
};
const DASH = '—';

/** What a column holds, read from the engine's own header: its words are data, as v1's own screens read them. */
function kindOf(label: string): 'machine' | 'cell' | 'people' | 'date' | 'text' {
  const name = label.trim().toLowerCase();
  if (name === 'machine' || name === 'machine id') return 'machine';
  if (name === 'cell') return 'cell';
  if (name === 'done by' || name === 'name') return 'people';
  if (name === 'date') return 'date';
  return 'text';
}

/** A printed row label that names a cell, not a total or an empty cell. */
const isCellName = (printed: string): boolean => printed !== '' && !/^plant total/i.test(printed);

/** Columns whose whole numbers are names, not amounts (a year, a code, a number in a list): never grouped. */
const NAMED_NUMBERS = /year|code|\bno\b|#|\bid\b/i;

function cellOf(
  kind: ReturnType<typeof kindOf>,
  printed: string,
  numeric: boolean,
  label = '',
): PrintedCell {
  if (kind === 'machine')
    return { text: printed, sort: printed, chips: printed === '' ? [] : [machineChip(printed)] };
  if (kind === 'cell')
    return { text: printed, sort: printed, chips: isCellName(printed) ? [cellChip(printed)] : [] };
  if (kind === 'people') return { text: printed, sort: printed, chips: personChips(printed) };
  if (kind === 'date') return { text: shortDate(printed), sort: dayValue(printed), chips: [] };
  if (!numeric) return { text: printed, sort: printed, chips: [] };
  if (MONEY.test(printed)) return { text: printed, sort: rupees(printed), chips: [] };
  // A bare "1585" beside "3,695" in the next column prints grouped like it; the sort reads the same number.
  const text = NAMED_NUMBERS.test(label) ? printed : groupedText(printed);
  return { text, sort: numberValue(printed), chips: [] };
}

/**
 * An engine table as the screen prints it. A column whose every cell the engine left empty is left out (the platform
 * printed an input there, which carries no text); `keep` lists the columns that stay whatever they hold.
 */
export function printedTable(
  table: PageTable & { measure?: string },
  chips: PrintedChip[] = [],
  keep: readonly number[] = [],
): PrintedTable {
  const columns = table.header.flatMap((label, at) => {
    const cells = table.rows.map((row) => row[at] ?? '');
    const empty = cells.every((cell) => cell.trim() === '');
    if (empty && !keep.includes(at)) return [];
    const numeric =
      !isLabelHead(label) &&
      // A column with nothing in it yet (the commentary form) is a column of words to be written, not of numbers.
      cells.some((c) => c.trim() !== '') &&
      cells.every((c) => c === DASH || c === '' || NUMBER.test(c) || MONEY.test(c));
    return [{ at, label, numeric, kind: kindOf(label) }];
  });
  return {
    title: table.title,
    header: columns.map(({ label, numeric }) => ({
      label,
      numeric,
      // A paired table's title names both measures ("BD % / PM % · BD %"): its own measure says what it holds.
      look: lookOfHeader(label, numeric, table.measure ?? table.title),
    })),
    rows: table.rows.map((row) =>
      columns.map((c) => cellOf(c.kind, row[c.at] ?? '', c.numeric, c.label)),
    ),
    chips,
  };
}
