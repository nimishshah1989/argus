/* eslint-disable i18next/no-literal-string -- icon names and typed unions only; every visible word comes in as a prop or t() */
import { Fragment, useEffect, useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChoiceControl } from './choice-control.js';
import { SEARCH_FROM } from './search-select.js';
import { cellMarks, rhythmOf, type Rhythm } from './table-rhythm.js';
import { fill } from '../../i18n/fill.js';
import type { Column, FilterChip, TableWords } from './data-table.js';
import { Takeaway, type TakeawayData } from './takeaway.js';
import { Icon } from './icons.js';
import { isSmall } from './table-rules.js';
import {
  ExpandButton,
  LookCell,
  MeasureCell,
  looksOf,
  type Looks,
  TableBar,
  TableHead,
  TableCount,
  MoreRows,
  measureOf,
  type SortState,
} from './table-parts.js';

export type PagedWords = Omit<TableWords, 'showing'> & {
  /** `{total}` rows, when the server counts the list. */
  showing: string;
  /** The button (and scroll marker) that asks for the next rows. */
  more: string;
  /** What the table says while the next page is coming. */
  loading: string;
};

/** A choice among the values the server printed for one column ("All" first), asked of the server, not of the page. */
export type SelectFilter = {
  key: string;
  label: string;
  all: string;
  value: string;
  options: string[];
  /** A filter with long options takes a capped width instead of the widest option's. */
  compact?: boolean;
  /** How an option reads, when its value (what the server filters by) is not how it is said (a printed date). */
  labelOf?: (option: string) => string;
  onChange: (value: string) => void;
};

type Props<R> = {
  /** The page the server just sent; the pages before it are held by the table. */
  rows: R[];
  rowKey: (row: R) => string;
  /** What the row's open button is called, when it is not the key (a key that holds ids is never said aloud). */
  rowLabel?: (row: R) => string;
  columns: Column<R>[];
  filters: FilterChip<R>[];
  chip: string;
  onChip: (key: string) => void;
  /** Search and sort are the server's; a table whose server cannot do one leaves it out. */
  query?: string;
  onQuery?: (query: string) => void;
  sort?: SortState;
  onSort?: (sort: SortState) => void;
  selects?: SelectFilter[];
  /** something outside the table (a select beside it) has narrowed the list */
  narrowed?: boolean;
  /**
   * 1-based: the page the server just sent. The table keeps every page before it and draws them all, in one scroll.
   * `total` known: the count line says it, and more pages follow until that many rows are held. Unknown: `hasNext`.
   */
  page: number;
  total?: number;
  hasNext?: boolean;
  onPage: (page: number) => void;
  loading: boolean;
  words: PagedWords;
  selected?: string;
  onOpen: (row: R) => void;
  /** Beside the title row: an action on the whole list (export). */
  extra?: ReactNode;
  /** A line under the table. */
  foot?: ReactNode;
  /** The line the table opens with, under its title (UX rule 60). The server pages the rows, so no rank and no fold. */
  takeaway?: TakeawayData;
  /** A row's detail, opened in place under it by the row's expand button (UX rule 64). */
  expand?: (row: R) => ReactNode;
};

const indian = new Intl.NumberFormat('en-IN');

/** One cell: the column's measure bar or its look, wearing the table's rhythm marks. */
function PagedCell<R>({
  c,
  row,
  cell,
}: {
  c: Column<R>;
  row: R;
  cell: { largest: number; looks: Looks<R>; rhythm: Rhythm };
}) {
  return (
    <td
      className={c.numeric ? 'v2-num-cell' : undefined}
      data-status={c.status?.(row)}
      {...cellMarks(cell.rhythm, c.key)}
    >
      {c.meaning ? (
        <MeasureCell column={c} row={row} largest={cell.largest} />
      ) : (
        <LookCell column={c} row={row} looks={cell.looks} />
      )}
    </td>
  );
}

/** The page's rows; each opens the drawer, by a click anywhere on it or by its action button. */
function PageRows<R>({ t, rows }: { t: Props<R>; rows: R[] }) {
  const [opened, setOpened] = useState<string[]>([]);
  const m = measureOf(t.columns)?.meaning;
  const largest = m ? Math.max(...t.rows.map(m.value)) : 0;
  // The server pages the rows: bars scale to the page, and no row is marked top, since the page is not the whole list.
  const looks = { ...looksOf(t.columns, t.rows, t.sort?.key), top: new Set<R>() };
  // Bands follow the rows as drawn (the page), so grey and white flip where the shown date changes.
  const rhythm = rhythmOf(t.columns, t.rows, rows);
  const toggle = (key: string) =>
    setOpened((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]));
  return (
    <tbody>
      {rows.map((row, i) => {
        const key = t.rowKey(row);
        return (
          <Fragment key={key}>
            <tr
              data-selected={key === t.selected}
              data-band={rhythm.bands[i] ?? 0}
              data-opens=""
              onClick={() => t.onOpen(row)}
            >
              {t.columns.map((c) => (
                <PagedCell key={c.key} c={c} row={row} cell={{ largest, looks, rhythm }} />
              ))}
              <td className="v2-row-action">
                {t.expand ? (
                  <ExpandButton
                    name={t.rowLabel?.(row) ?? key}
                    open={opened.includes(key)}
                    onToggle={() => toggle(key)}
                  />
                ) : null}
                <RowOpenButton
                  word={t.words.open}
                  name={t.rowLabel?.(row) ?? key}
                  onOpen={() => t.onOpen(row)}
                />
              </td>
            </tr>
            {t.expand && opened.includes(key) ? (
              <tr className="v2-expand-row">
                <td colSpan={t.columns.length + 1}>{t.expand(row)}</td>
              </tr>
            ) : null}
          </Fragment>
        );
      })}
    </tbody>
  );
}

function Selects({ selects }: { selects: SelectFilter[] }) {
  return (
    <div className="v2-table-selects">
      {selects.map((s) =>
        s.options.length >= SEARCH_FROM ? (
          <SearchFilter key={s.key} s={s} />
        ) : (
          <label key={s.key} className="v2-select-field">
            {s.label}
            <select
              aria-label={s.label}
              data-compact={s.compact || undefined}
              value={s.value}
              onChange={(e) => s.onChange(e.target.value)}
            >
              <option value="">{s.all}</option>
              {s.options.map((o) => (
                <option key={o} value={o}>
                  {s.labelOf ? s.labelOf(o) : o}
                </option>
              ))}
            </select>
          </label>
        ),
      )}
    </div>
  );
}

/** A filter over a long list (machines, people): one box to type into (ADR 0296). */
function SearchFilter({ s }: { s: SelectFilter }) {
  const id = useId();
  return (
    <div className="v2-select-field">
      <label htmlFor={id}>{s.label}</label>
      <ChoiceControl
        id={id}
        ariaLabel={s.label}
        className="v2-ss-compact"
        value={s.value}
        options={s.options.map((o) => ({ value: o, label: s.labelOf ? s.labelOf(o) : o }))}
        empty={s.all}
        onChange={s.onChange}
      />
    </div>
  );
}

/**
 * Every page the reader has scrolled through so far, in order (Bhaven's review row 33: no page buttons, the rows keep
 * going down). Page 1 starts the list again: a new search, chip, select or sort always asks for page 1.
 */
function useHeldPages<R>(
  rows: R[],
  at: { page: number; loading: boolean; rowKey: (row: R) => string },
): R[] {
  const { page, loading, rowKey } = at;
  const [held, setHeld] = useState<Record<number, R[]>>({});
  // A screen may hand the same page over as a new array on every draw: keep the state as it is unless the rows
  // themselves changed, or every draw would set it again and draw again.
  const keys = rows.map(rowKey).join('\u0000');
  useEffect(() => {
    if (loading) return;
    setHeld((was) => {
      if (page !== 1 && was[page]?.map(rowKey).join('\u0000') === keys) return was;
      if (
        page === 1 &&
        Object.keys(was).length === 1 &&
        was[1]?.map(rowKey).join('\u0000') === keys
      )
        return was;
      return page === 1 ? { 1: rows } : { ...was, [page]: rows };
    });
  }, [keys, page, loading]); // `keys` stands for `rows` and `rowKey`
  const shown: R[] = [];
  if (page !== 1) for (let n = 1; n < page; n += 1) shown.push(...(held[n] ?? []));
  return loading ? shown : [...shown, ...rows];
}

/** Whether another page follows: counted when the server counts the list, else as the server says. */
function morePages<R>({ total, hasNext }: Props<R>, held: number): boolean {
  return total === undefined ? hasNext === true : held < total;
}

/** A search, a chip, a select or an outside narrowing has cut the list. */
function filteredOf<R>({ query, chip, selects, narrowed }: Props<R>): boolean {
  return (
    (query ?? '').trim() !== '' ||
    (chip !== '' && chip !== 'all') ||
    (selects ?? []).some((s) => s.value !== '') ||
    narrowed === true
  );
}

/**
 * What the count line says: "1,343 rows" when the server counts the list. A known total under 10 that nothing filters
 * says nothing (ADR 0036 R13: the whole list is in view); filtered, the count stays.
 */
function countOf<R>(p: Props<R>): string {
  if (p.total === undefined || (isSmall(p.total) && !filteredOf(p))) return '';
  return fill(p.words.showing, { total: indian.format(p.total) });
}

/**
 * A v2 table whose rows live on the server: search, filter chips and selects that ask it, sort that asks it. The rows
 * scroll inside the table and the next page is asked for as the reader nears the end (Bhaven's review row 33). A row
 * opens the drawer.
 */
export function PagedTable<R>(props: Props<R>) {
  const { words, columns, loading, page } = props;
  const rows = useHeldPages(props.rows, { page, loading, rowKey: props.rowKey });
  const more = morePages(props, rows.length);
  return (
    <section className="v2-card v2-table-card" aria-label={words.title} aria-busy={loading}>
      <TableBar
        title={words.title}
        search={words.search}
        query={props.query ?? ''}
        onQuery={props.onQuery ?? (() => {})}
        chips={props.filters}
        chip={props.chip}
        onChip={props.onChip}
        hideSearch={props.onQuery === undefined}
        end={props.extra}
      />
      {props.takeaway ? <Takeaway data={props.takeaway} /> : null}
      {props.selects?.length ? <Selects selects={props.selects} /> : null}
      <div className="v2-table-scroll">
        <table className="v2-table">
          <TableHead columns={columns} sort={props.sort} onSort={props.onSort ?? (() => {})} />
          <PageRows t={props} rows={rows} />
        </table>
        <MoreRows
          more={more}
          loading={loading}
          onNext={() => props.onPage(page + 1)}
          label={words.more}
        />
        <div role="status">
          {loading ? <p className="v2-no-results">{words.loading}</p> : null}
          {!loading && rows.length === 0 ? (
            <p className="v2-no-results">{words.noResults}</p>
          ) : null}
        </div>
      </div>
      <TableCount text={countOf(props)} />
      {props.foot}
    </section>
  );
}

/** A row's open button (Nimish, 23 Dec: "the open button is not a proper open button"): a small secondary button
    with its word and an arrow, always shown, at the row's right edge, the same on every table. The accessible name
    keeps the row's name ("Open TC-12"); on a phone the word folds away and the arrow stays a bordered button. */
export function RowOpenButton({
  word,
  name,
  onOpen,
}: {
  /** The table's own word for opening; the kit's "Open" when it has none. */
  word: string | undefined;
  name: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const shown = word ?? t('v2m.open');
  return (
    <button
      type="button"
      className="v2-btn v2-btn-secondary v2-btn-small v2-row-open"
      aria-label={`${shown} ${name}`}
      onClick={(e) => (e.stopPropagation(), onOpen())}
    >
      <span className="v2-row-open-word" aria-hidden="true">
        {shown}
      </span>
      <Icon name="chevronRight" />
    </button>
  );
}
