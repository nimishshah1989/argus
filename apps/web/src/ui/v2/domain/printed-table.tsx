import { useContext } from 'react';
import { QUARTER_LINE } from '@uptimo/shared/quarter-rows';
import { MonthDaysContext } from '../../chart/chart-months.js';
import { useTranslation } from 'react-i18next';
import { printedTakeaway } from '../../../screens/v2/insight.js';
import {
  DataTable,
  type Column,
  type FilterChip,
  type TableWords,
} from '../../../ui/v2/data-table.js';
import {
  EntityChip,
  EntityOpenContext,
  type EntityChipProps,
  type EntityRef,
} from '../entity-chip.js';
import type { Meaning, TakeawayData } from '../takeaway.js';
import type { ColumnLook } from '../table-look.js';
import { DownloadExcel } from '../download-excel.js';
import { groupedCount } from '../format.js';
import { cutOf, withHeat, withRunning } from './engine-table.js';
import { fileOf, printedSheet } from './printed-sheet.js';
import { deltaTone } from '../table-rhythm.js';
import { withQuarters, type QuarterWords } from './quarters.js';
import './quarters.css';

/** One cell of an engine table: what to print, what orders it, and the chips it holds (a machine, the people who did it). */
export type PrintedCell = { text: string; sort: number | string; chips: EntityChipProps[] };

/** A filter chip on a printed table: keeps the rows whose `column` holds `value` (`match` absent: every row). */
export type PrintedChip = { key: string; label: string; match?: { column: number; value: string } };

/** An engine table ready to print: the engine's own header and cells, dates as DD-MMM-YYYY, codes and names as chips. */
export type PrintedTable = {
  title: string;
  /** `look`: how the column colours itself (ADR 0061), read from the engine's header by `lookOfHeader`. */
  /** `summary`: a column the kit added after the engine's own, such as a quarter average (ADR 0322). */
  header: { label: string; numeric: boolean; look?: ColumnLook; summary?: boolean }[];
  rows: PrintedCell[][];
  chips: PrintedChip[];
  /** What the table counts and how to read it, in the platform's own words: one quiet line under its title. */
  note?: string;
  /**
   * The table's measure (ticket 620): its column, read by each cell's numeric `sort`, and what it means. The table then
   * opens with the takeaway `printedTakeaway` picks, ranks worst first, marks the worst row, bars and folds.
   */
  meaning?: Meaning & { column: number };
  /** Keeps its rows on a phone instead of cards (`DataTable` phoneRows): the Problem groups editor, led by its Order arrows. */
  phoneRows?: boolean;
};

type Row = { id: string; cells: PrintedCell[] };

function content(cell: PrintedCell, numeric = false) {
  if (cell.chips.length === 0) {
    const tone = deltaTone(cell.text);
    const text = numeric ? groupedCount(cell.text) : cell.text;
    return tone ? <span className={`v2-seg v2-seg-${tone}`}>{text}</span> : text;
  }
  return (
    <div className="v2-row v2-gap-6">
      {cell.chips.map((chip) => (
        <EntityChip key={chip.id} {...chip} />
      ))}
    </div>
  );
}

/** The table with its quarter averages when it is a month-by-month table of counts or hours (ADR 0322). */
function useQuartered(table: PrintedTable): PrintedTable {
  const { t } = useTranslation();
  const words: QuarterWords = {
    quarter: (n, yy) => t(yy ? 'elevate.quarterYear' : 'elevate.quarter', { n, yy }),
    soFar: (label) => t('elevate.soFar', { label }),
    ofMonths: (head) => t('elevate.ofMonths', { head }),
    whole: (years) => t(years > 1 ? 'elevate.periodAvg' : 'elevate.yearAvg'),
    note: t('elevate.quarterNote'),
  };
  return withQuarters(table, useContext(MonthDaysContext), words);
}

/** The table's filter chips as the kit's: a chip keeps the rows whose column holds its value. */
const filtersOf = (table: PrintedTable): FilterChip<Row>[] =>
  table.chips.map((c) => ({
    key: c.key,
    label: c.label,
    test: c.match ? (r) => r.cells[c.match!.column]?.text === c.match!.value : undefined,
  }));

/** A table whose rows name nothing has no Open buttons (29 Dec sweep: "Open" on rows that opened nothing). */
/**
 * A table whose every row is blank (the report's commentary form before anyone writes in it) draws no rows, so the
 * table says "No rows to show." instead of a stack of empty stripes (30 Dec sweep).
 */
function filled(rows: PrintedCell[][]): PrintedCell[][] {
  const blank = (cell: PrintedCell) => cell.text.trim() === '' && cell.chips.length === 0;
  return rows.every((cells) => cells.every(blank)) ? [] : rows;
}

function namesSomething(table: PrintedTable): boolean {
  return table.rows.some((cells) => cells.some((c) => c.chips.length > 0));
}

/** A row's Open opens the first thing the row names. */
function openFirstChip(row: Row, open: (ref: EntityRef) => void): void {
  const first = row.cells.flatMap((c) => c.chips)[0];
  if (first) open(first);
}

/** What a row's Open reads out: the thing it opens (its first chip), else its first cell; never the row's index. */
function rowName(row: Row): string {
  const first = row.cells.flatMap((c) => c.chips)[0];
  return first?.label ?? row.cells[0]?.text ?? row.id;
}

/**
 * Any table the engine printed, as the kit's table: every column the engine sent, sortable (the order its numbers
 * and dates carry), searchable, ten rows a page, with a machine or a person in a cell as a chip. A row opens the first
 * machine it names, or the first person. Its own Download Excel sits by its title (Bhaven's review row 66).
 */
export function PrintedDataTable({
  table: given,
  words,
  selected,
  takeaway,
}: {
  table: PrintedTable;
  words: TableWords;
  selected?: string;
  /** The section's own line, drawn in the card under its title (Nimish, 23 Dec: never loose between two cards). */
  takeaway?: TakeawayData | null;
}) {
  const open = useContext(EntityOpenContext);
  const { t } = useTranslation();
  const table = useQuartered(given);
  const rows: Row[] = filled(table.rows).map((cells, at) => ({ id: String(at), cells }));
  const { meaning } = table;
  const columns: Column<Row>[] = table.header.map((h, at) => ({
    key: String(at),
    label: h.label,
    numeric: h.numeric,
    look: h.look,
    summary: h.summary,
    sortBy: h.label === '' ? undefined : (r) => r.cells[at]?.sort ?? '',
    ...(meaning?.column === at
      ? { meaning: { ...meaning, value: (r: Row) => Number(r.cells[at]?.sort) } }
      : {}),
    cell: (r) => (r.cells[at] ? content(r.cells[at], h.numeric) : null),
  }));
  const cut = cutOf(table, rows);
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.id}
      rowLabel={rowName}
      columns={withHeat(withRunning(columns, table, rows, t('elevate.running')), table, rows)}
      filters={filtersOf(table)}
      text={(r) => r.cells.map((c) => c.text).join(' ')}
      words={{
        ...words,
        title: table.title || words.title,
        ...(table.note ? { sub: table.note } : {}),
      }}
      selected={selected}
      aside={
        table.rows.length > 0 ? (
          <DownloadExcel file={fileOf(table.title)} sheets={[printedSheet(table)]} />
        ) : undefined
      }
      cut={cut}
      phoneRows={given.phoneRows}
      subtotal={(r) => QUARTER_LINE.test(r.cells[0]?.text ?? '')}
      cutNote={t('elevate.cutNote')}
      takeaway={takeaway ?? printedTakeaway(table, t) ?? undefined}
      onOpen={namesSomething(table) ? (r) => openFirstChip(r, open) : undefined}
    />
  );
}
