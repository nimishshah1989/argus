import { Fragment, useContext, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cumulativeCut, runningShare } from '../cumulative-cut.js';
import { deltaTone } from '../table-rhythm.js';
import { printedTakeaway } from '../../../screens/v2/insight.js';
import { Button } from '../button.js';
import { DataTable, type Column, type FilterChip, type TableWords } from '../data-table.js';
import { EntityChip, EntityOpenContext, type EntityChipProps } from '../entity-chip.js';
import type { Meaning, TakeawayData } from '../takeaway.js';
import type { ColumnLook } from '../table-look.js';

/** One printed cell: what it says, what it sorts by, and the thing it names when it names one. */
export type Cell = {
  text: string;
  sort: number | string;
  chip?: EntityChipProps;
  /** Several things in one cell (the machines a fault happened on). */
  chips?: EntityChipProps[];
  /** What goes between several chips ("4 → 2"). */
  join?: string;
  /** A button in the cell: its id goes to `onAction`; `text` is its label. */
  action?: string;
  /** A word the engine printed beside the thing (a machine marked "NOT IN PRODUCTION DATA"). */
  note?: string;
  /** A link out of the page (a ticket on the desk): `text` is what it says. */
  href?: string;
  /** A bar under the text, its length this share (0 to 1) of the longest in its column: length is the message. */
  bar?: number;
};

export type EngineTableWords = TableWords & { all: string };

/** A table of the engine's printed cells, ready to draw: numbers right, every cell sortable, the chips that filter it. */
export type TableModel = {
  id: string;
  title: string;
  header: {
    label: string;
    numeric: boolean;
    /** A column of buttons: not sorted. */ fixed?: boolean;
    /** How the column colours itself (ADR 0061), read from the engine's header by `lookOfHeader`. */
    look?: ColumnLook;
  }[];
  rows: Cell[][];
  /** Filter chips after "All": each keeps the rows whose `column` says `key`. */
  chips: { key: string; label: string; column: number }[];
  words: EngineTableWords;
  /**
   * The table's measure (ticket 620): its column, read by each cell's numeric `sort`, and what it means. The table then
   * opens with the takeaway `printedTakeaway` picks, ranks worst first, marks the worst row, bars and folds.
   */
  meaning?: Meaning & { column: number };
};

type Row = { id: string; cells: Cell[] };

/** The thing a row opens in the drawer: the first thing it names; a row that names nothing opens nothing. */
const firstChip = (row: Row): EntityChipProps | undefined =>
  row.cells.find((c) => c.chip)?.chip ?? row.cells.find((c) => c.chips?.length)?.chips?.[0];

/** What a row opens: the link it prints (its ticket) when the table follows links, else the first thing it names. */
export function rowTarget(row: Row, follows: boolean): { name: string; href?: string } {
  const link = follows ? row.cells.find((c) => c.href) : undefined;
  if (link) return { name: String(link.sort), href: link.href };
  return { name: firstChip(row)?.id ?? row.id };
}

/** This many characters on average is a sentence, as table-rhythm's `LONG`. */
const SENTENCE = 24;
/**
 * A column that prints a sentence but sorts by a short code ("both" for "Acknowledge and restore clocks breached"). The
 * kit reads widths from the sort values, so it would hold the sentence on one line and run it under the Open button.
 */
function printsLonger(rows: Cell[][], at: number): boolean {
  const cells = rows.flatMap((row) => row[at] ?? []).filter((c) => c.text.trim() !== '');
  if (cells.length === 0 || cells.some((c) => typeof c.sort !== 'string')) return false;
  const length = (of: (c: Cell) => string) => cells.reduce((sum, c) => sum + of(c).length, 0);
  const printed = length((c) => c.text);
  return printed / cells.length >= SENTENCE && printed > length((c) => String(c.sort));
}

function columnsOf(table: TableModel, onAction?: (id: string) => void): Column<Row>[] {
  const { meaning } = table;
  return table.header.map((h, i) => ({
    key: `c${i}`,
    label: h.label,
    numeric: h.numeric,
    look: h.look,
    prose: printsLonger(table.rows, i) || undefined,
    ...(h.fixed ? {} : { sortBy: (row: Row) => row.cells[i]?.sort ?? '' }),
    ...(meaning?.column === i
      ? { meaning: { ...meaning, value: (row: Row) => Number(row.cells[i]?.sort) } }
      : {}),
    cell: (row) => {
      const cell = row.cells[i];
      if (!cell) return null;
      if (meaning?.column === i) return cell.text; // the kit draws this column's bar
      if (cell.action)
        return (
          <span onClick={(e) => e.stopPropagation()}>
            <Button onClick={() => onAction?.(cell.action ?? '')}>{cell.text}</Button>
          </span>
        );
      if (cell.chips?.length)
        return cell.chips.map((chip, at) => (
          <Fragment key={`${at}-${chip.id}`}>
            {at > 0 ? cell.join : null}
            <EntityChip {...chip} />
          </Fragment>
        ));
      if (cell.bar !== undefined)
        return (
          <span className="v2-cellbar">
            {cell.text}
            <span className="v2-cellbar-track" aria-hidden="true">
              <span
                style={{ width: `${Math.min(100, Math.max(0, cell.bar * 100)).toFixed(1)}%` }}
              />
            </span>
          </span>
        );
      if (cell.href)
        return (
          <a className="v2-ref" href={cell.href} onClick={(e) => e.stopPropagation()}>
            {cell.text}
          </a>
        );
      if (!cell.chip) {
        const tone = deltaTone(cell.text);
        return tone ? <span className={`v2-seg v2-seg-${tone}`}>{cell.text}</span> : cell.text;
      }
      return (
        <>
          <EntityChip {...cell.chip} />
          {cell.note ? <span className="v2-sub"> {cell.note}</span> : null}
        </>
      );
    },
  }));
}

/** A header that names a total that adds up (hours, breakdowns, cost), not a rate, an average or a share. */
const ADDS_UP = /\bhours?\b|\bhrs\b|downtime|breakdowns|\bbd\b|cost|₹|entries|times/i;
const NOT_ADDS = /mttr|mtbf|avg|average|%|\/|\bper\b|rate|share/i;
/** A total or sub-total row the engine prints at the foot: it is the sum of the rows, not one of them. */
// A quarter's total line under the annual months (ADR 0323) is a total too: it never counts in a share or a cut.
const TOTAL_ROW = /^(plant )?total\b|^Q[1-4] total\b/i;

/**
 * The column whose top rows make half of a loss: the table's own additive measure, else the first loss column whose
 * header names a total. -1 when the table has none (nothing to add up, or only rates).
 */
export function additiveColumn(table: {
  header: { label: string; numeric: boolean; look?: ColumnLook }[];
  meaning?: { worse: 'high' | 'low'; additive?: boolean; column: number };
}): number {
  const { meaning } = table;
  if (meaning) return meaning.additive && meaning.worse === 'high' ? meaning.column : -1;
  return table.header.findIndex(
    (h) => h.look === 'loss' && h.numeric && ADDS_UP.test(h.label) && !NOT_ADDS.test(h.label),
  );
}

/** The rows that together make half of the table's additive loss, or undefined when it has none. */
export function cutOf(
  table: Parameters<typeof additiveColumn>[0],
  rows: { id: string; cells: { sort: number | string }[] }[],
): ReadonlySet<string> | undefined {
  const at = additiveColumn(table);
  return at < 0
    ? undefined
    : cumulativeCut(
        rows.filter((r) => !TOTAL_ROW.test(String(r.cells[0]?.sort ?? ''))),
        (r) => r.id,
        (r) => Number(r.cells[at]?.sort),
      );
}

/**
 * The additive loss column of a table, with each row's running share of the total under its number ("52%", largest
 * first), so the reader sees where the half is reached. The column and its order are the engine's own; only the cell
 * grows a quiet second line. Total rows get none, and a column the kit draws as the measure (a bar) is left alone.
 */
export function withRunning<R extends { id: string; cells: { sort: number | string }[] }>(
  columns: Column<R>[],
  table: Parameters<typeof additiveColumn>[0],
  rows: R[],
  label: string,
): Column<R>[] {
  const at = additiveColumn(table);
  const target = columns[at];
  if (at < 0 || !target || target.meaning) return columns;
  const share = runningShare(
    rows.filter((r) => !TOTAL_ROW.test(String(r.cells[0]?.sort ?? ''))),
    (r) => r.id,
    (r) => Number(r.cells[at]?.sort),
  );
  const wrapped: Column<R> = {
    ...target,
    cell: (r) => {
      const value = share.get(r.id);
      return (
        <span
          className="v2-running-cell"
          data-running={value === undefined ? undefined : `${Math.round(value * 100)}%`}
          data-running-word={value === undefined ? undefined : label}
          title={value === undefined ? undefined : label}
        >
          {target.cell(r)}
        </span>
      );
    },
  };
  return columns.map((c, i) => (i === at ? wrapped : c));
}

/** A month column as the engine heads it: "Jan", or "Jan 26" across years. */
const MONTH = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)( \d\d)?$/i;

/**
 * A people-by-month (or machine-by-month) table, read as a heat matrix the way Bhavin draws his month grids: when at
 * least three columns are months, each month cell gets a tint of the kit's neutral heat in five steps by its share of
 * the largest month cell (`data-heat` 1 to 5 on a wrapper; `elevate.css` tints the cell). A 0, a dash and the total
 * row stay plain, and the cell's text is the engine's own.
 */
export function withHeat<R extends { id: string; cells: { sort: number | string }[] }>(
  columns: Column<R>[],
  table: { header: readonly { label: string }[] },
  rows: R[],
): Column<R>[] {
  const months = table.header.flatMap((h, i) => (MONTH.test(h.label.trim()) ? [i] : []));
  if (months.length < 3) return columns;
  const body = rows.filter((r) => !TOTAL_ROW.test(String(r.cells[0]?.sort ?? '')));
  const inBody = new Set(body.map((r) => r.id));
  const value = (r: R, at: number) => Number(r.cells[at]?.sort);
  const top = Math.max(
    0,
    ...body.flatMap((r) => months.map((at) => value(r, at))).filter(Number.isFinite),
  );
  if (top <= 0) return columns;
  return columns.map((c, at) => {
    if (!months.includes(at)) return c;
    return {
      ...c,
      cell: (r: R) => {
        const v = value(r, at);
        const level =
          inBody.has(r.id) && Number.isFinite(v) && v > 0 ? Math.ceil((5 * v) / top) : 0;
        return level > 0 ? <span data-heat={level}>{c.cell(r)}</span> : c.cell(r);
      },
    };
  });
}

/**
 * The engine's own table in the kit's table: search over every cell, a chip for each common value of one column, sort
 * on every column, ten rows a page. A cell that names a machine or a cell is a chip, and its row opens that thing.
 */
export function EngineTable({
  table,
  onAction,
  onLink,
  aside,
  headed = false,
  takeaway,
}: {
  table: TableModel;
  onAction?: (id: string) => void;
  /** Given when each row is the thing it links to (a ticket): the row opens that link, not the machine it names. */
  onLink?: (href: string) => void;
  /** Beside the title (the way to the rows behind the table's figure). */
  aside?: ReactNode;
  /** The card around it already draws a heading: the table keeps its title as its label only. */
  headed?: boolean;
  /** The section's own line, drawn in the card under its title (23 Dec). */
  takeaway?: TakeawayData | null;
}) {
  const open = useContext(EntityOpenContext);
  const { t } = useTranslation();
  const rows: Row[] = table.rows.map((cells, i) => ({ id: String(i), cells }));
  const named = rows.some((row) => firstChip(row));
  const cut = cutOf(table, rows);
  const filters: FilterChip<Row>[] = [
    { key: 'all', label: table.words.all },
    ...table.chips.map((c) => ({
      key: c.key,
      label: c.label,
      test: (row: Row) => row.cells[c.column]?.text === c.key,
    })),
  ];
  return (
    <DataTable
      rows={rows}
      rowKey={(row) => row.id}
      rowLabel={(row) => rowTarget(row, !!onLink).name}
      columns={withHeat(
        withRunning(columnsOf(table, onAction), table, rows, t('elevate.running')),
        table,
        rows,
      )}
      filters={filters}
      text={(row) => row.cells.map((c) => c.text).join(' ')}
      words={table.words}
      aside={aside}
      headed={headed}
      cut={cut}
      cutNote={t('elevate.cutNote')}
      takeaway={takeaway ?? printedTakeaway(table, t) ?? undefined}
      onOpen={
        named
          ? (row) => {
              const { href } = rowTarget(row, !!onLink);
              if (href) return onLink?.(href);
              const chip = firstChip(row);
              if (chip) open({ kind: chip.kind, id: chip.id });
            }
          : undefined
      }
    />
  );
}
