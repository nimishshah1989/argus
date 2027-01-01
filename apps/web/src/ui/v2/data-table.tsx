// lean-allow: the v2 kit table owns search, filters, sort, paging and the row drawer in one place; splitting it is its own change.
import { useContext, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { fill } from '../../i18n/fill.js';
import { EntityOpenContext, EntityOpensContext } from './entity-chip.js';
import { entityOfRow } from './row-entity.js';
import { MOTION } from './motion.js';
import {
  ExpandButton,
  FoldRow,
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
import { RowOpenButton } from './paged-table.js';
import { isSmall } from './table-rules.js';
import { Icon } from './icons.js';
import { useKeptScrollTop, useKeptState } from './kept-place.js';
import { foldAt, missesTarget, rowName, tablePage, worstFirst } from './table-model.js';
import { Takeaway, type Meaning, type TakeawayData } from './takeaway.js';
import type { Status } from './status.js';
import { applyFilters, optionsOf, type TableSelect } from './table-filters.js';
import { SelectField } from './select-field.js';
import type { ColumnLook, DurationUnit } from './table-look.js';
import { cellMarks, rhythmOf, type Rhythm } from './table-rhythm.js';

export type Column<R> = {
  key: string;
  label: string;
  /** Right-aligned, in the number face, tabular. */
  numeric?: boolean;
  /** Sortable when given: what the column sorts by. */
  sortBy?: (row: R) => number | string;
  cell: (row: R) => ReactNode;
  /** A mark drawn before a number column's value, inside its bar (an exception's icon), so every row keeps one look. */
  flag?: (row: R) => ReactNode;
  /**
   * The table's measure (ticket 620, at most one column has it): what its number is and what it means. The table then
   * ranks worst first, marks the worst row, draws the number as a bar and folds the tail.
   */
  meaning?: Meaning & { value: (row: R) => number };
  /**
   * How the column colours itself (ADR 0061): a meaning bars its numbers and marks its top rows, `category` makes its
   * words pills, `plain` leaves an id, a date or a count alone. Absent: plain, or the measure's own meaning.
   */
  look?: ColumnLook;
  /** A duration column: its numbers are in this unit and read as time ("40 min", "2 h 26 min"); `sortBy` stays the number. */
  unit?: DurationUnit;
  /** What the cell's figure means (ADR 0036): the cell's `<td>` wears it as `data-status`; absent → no attribute. */
  status?: (row: R) => Status;
  /** Rows with the same value here share a band, and the band flips when it changes (a log's day). See table-rhythm. */
  group?: (row: R) => string;
  /** Free text: the one kind of column whose cells wrap. Absent: worked out from the sort values. See table-rhythm. */
  prose?: boolean;
  /** A summary the kit added after the months (a quarter average, ADR 0322): drawn apart from them (`v2-summary`). */
  summary?: boolean;
};
export type FilterChip<R> = { key: string; label: string; test?: (row: R) => boolean };
export type TableWords = {
  title: string;
  /** One quiet line under the title. */
  sub?: string;
  /** The search box's prompt, e.g. "Search 125 machines". */
  search: string;
  /** `{from}`–`{to}` of `{total}`. */
  showing: string;
  noResults: string;
  /**
   * What an empty list means and how it fills, e.g. "No trips in January yet. Log one above." Given, a table with no
   * rows at all draws its title and this line only: no column heads, no total of zeros (1 Jan 2027 polish).
   */
  empty?: string;
  /** The row action's name, e.g. "Open". */
  open?: string;
};

/** A table with more columns than this scrolls sideways inside its card instead of running past it. */

type TableProps<R> = {
  rows: R[];
  rowKey: (row: R) => string;
  /** What the row's open button is called, when it is not the key (a machine that appears in many rows). */
  rowLabel?: (row: R) => string;
  columns: Column<R>[];
  filters: FilterChip<R>[];
  text: (row: R) => string;
  words: TableWords;
  initialSort?: SortState;
  selected?: string;
  /** The page above already draws the title as its heading: the table keeps it as its label and draws no second one. */
  headed?: boolean;
  /** Beside the title. */
  aside?: ReactNode;
  /**
   * What a row opens in the drawer. Left out, a row that names a machine, cell, person or decision (`entityOfRow`)
   * opens that in the drawer (UX rule 18, ADR 0060); a table whose rows name nothing has rows that are not buttons.
   */
  onOpen?: (row: R) => void;
  /**
   * The row's own buttons (a settings row's Edit and Open), drawn in the action cell pinned to the right edge, so every
   * row's buttons line up in one column however wide the table is (Nimish, 29 Dec: "the buttons are anywhere").
   */
  action?: (row: R) => ReactNode;
  /** The line the table opens with, under its title (UX rule 60). */
  takeaway?: TakeawayData;
  /** A row's detail, opened in place under it by the row's expand button (UX rule 64). */
  expand?: (row: R) => ReactNode;
  /**
   * The table's total (ADR 0036 R14), one cell per column in column order: drawn as the footer
   * (`<tfoot><tr class="v2-total">`, one `<td>` per column, the action cell empty), never a row in `<tbody>`, never
   * sorted, ranked or folded. Under 10 rows (`isSmall(rows.length)`, all rows) the table has no search and no pager.
   */
  total?: ReactNode[];
  /**
   * A subtotal line inside the body, such as a quarter's total under its months (ADR 0324): drawn in place with
   * `data-subtotal`, but never counted when the table sizes its bars and tints or marks its top rows.
   */
  subtotal?: (row: R) => boolean;
  /**
   * Dropdown filters (ADR 0036 R16): one `SelectField` per select (first option `insight.filter.all` with {label},
   * options `optionsOf(rows, select)`), then a "Reset filters" button (`insight.filter.reset`) that clears them all,
   * shown only when something is chosen. Rows go through `applyFilters` before search and sort.
   */
  selects?: TableSelect<R>[];
  /**
   * The row keys that together make up half of the table's additive loss (`cumulativeCut`): their rows are shaded
   * (`data-cut`) and `cutNote` says why under the table.
   */
  cut?: ReadonlySet<string>;
  cutNote?: string;
  /** Drawn under the rows: e.g. a "load older" button. */
  more?: ReactNode;
  /** Keeps the rows on a phone where the table would read as cards (an editor whose first column is not the row's name). */
  phoneRows?: boolean;
};

const INDIAN = new Intl.NumberFormat('en-IN');
/** How many rows a table draws at first, and how many more each time its scroll nears the end. */
const DRAWN = 50;

/** A table's place is kept under its title; a table with no title keeps none. */
const slotOf = (title: string) => (title ? `table:${title}` : null);
const part = (slot: string | null, name: string) => (slot === null ? null : `${slot}:${name}`);

const rankedBy = <R,>(rows: R[], measure: Column<R>['meaning']) =>
  measure ? worstFirst(rows, measure.value, measure.worse) : rows;

const filtered = <R,>(t: TableProps<R>, chosen: Record<string, string>) =>
  applyFilters(t.rows, t.selects ?? [], chosen);

/**
 * Every row is in the table, drawn DRAWN at a time as the reader scrolls it (Bhaven's review row 33), so a long table
 * opens fast. A new search, chip, select or sort (`changes`) draws from the top again.
 */
function useDrawn<R>(
  rows: R[],
  changes: number,
  slot: string | null,
): { rows: R[]; drawMore: (() => void) | null } {
  const [drawn, setDrawn] = useKeptState({ at: 0, upTo: DRAWN }, part(slot, 'drawn'));
  const upTo = drawn.at === changes ? drawn.upTo : DRAWN;
  return {
    rows: rows.slice(0, upTo),
    drawMore: rows.length > upTo ? () => setDrawn({ at: changes, upTo: upTo + DRAWN }) : null,
  };
}

/** What the reader has asked of a table (search, chip, sort, page) and the page that answers it. */
function useTable<R>(props: TableProps<R>) {
  const { columns, filters, text, initialSort } = props;
  const slot = slotOf(props.words.title);
  // Back to this page finds the table as the reader left it (Bhaven's review row 40).
  const [chosen, setChosen] = useKeptState<Record<string, string>>({}, part(slot, 'chosen'));
  const [query, setQuery] = useKeptState('', part(slot, 'query'));
  const [chip, setChip] = useKeptState(filters[0]?.key ?? '', part(slot, 'chip'));
  const [sort, setSort] = useKeptState<SortState | undefined>(initialSort, part(slot, 'sort'));
  const [page, setPage] = useKeptState(1, part(slot, 'page'));
  const [changes, setChanges] = useKeptState(0, part(slot, 'changes'));
  /** A new search, chip or sort goes back to page 1, and the rows re-flow in. */
  const changed =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
      setChanges((n) => n + 1);
    };
  const [unfolded, setUnfolded] = useKeptState(false, part(slot, 'unfolded'));
  const measure = measureOf(columns)?.meaning;
  // Worst first until the reader chooses a sort; a chosen sort wins.
  const kept = filtered(props, chosen);
  const ranked = rankedBy(kept, measure);
  const view = tablePage(sort ? kept : ranked, {
    query,
    text,
    filter: filters.find((f) => f.key === chip)?.test,
    sortBy: columns.find((c) => c.key === sort?.key)?.sortBy,
    dir: sort?.dir,
    page,
    // Every row, scrolling inside the table (Bhaven's review row 33): no page buttons.
    size: Number.POSITIVE_INFINITY,
  });
  // The untouched view folds its tail.
  const untouched = !sort && changes === 0 && page === 1 && !unfolded;
  const fold = foldOf(ranked, measure, untouched);
  const ask = {
    query,
    chip,
    sort,
    onQuery: changed(setQuery),
    onChip: changed(setChip),
    onSort: changed(setSort),
    chosen,
    onChosen: changed(setChosen),
    setPage,
  };
  const { rows, drawMore } = useDrawn(view.rows, changes, slot);
  return {
    view: { ...view, rows },
    drawMore,
    changes,
    ask,
    fold,
    unfold: () => setUnfolded(true),
    worst: measure && ranked[0],
  };
}

type Fold = { at: number; hidden: number; within: boolean };

/** Where the worst-first rows fold, and what the folded tail holds; counted over all rows, not the page. */
function foldOf<R>(
  ranked: R[],
  measure: Column<R>['meaning'],
  untouched: boolean,
): Fold | undefined {
  if (!measure || !untouched) return undefined;
  const at = foldAt(ranked.map(measure.value), measure);
  if (at >= ranked.length) return undefined;
  const hidden = ranked.slice(at);
  const within = !!measure.target && !hidden.some((r) => missesTarget(measure.value(r), measure));
  return { at, hidden: hidden.length, within };
}

/** The dropdown filters (ADR 0036 R16), and the button that clears them all once any is chosen. */
function Selects<R>({
  selects,
  rows,
  chosen,
  onChosen,
}: {
  selects: TableSelect<R>[];
  rows: R[];
  chosen: Record<string, string>;
  onChosen: (chosen: Record<string, string>) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="v2-table-selects">
      {selects.map((s) => (
        <SelectField
          key={s.key}
          label={s.label}
          all={s.all ?? fill(t('insight.filter.all'), { label: s.label })}
          value={chosen[s.key] ?? ''}
          options={optionsOf(rows, s).map((o) => ({ key: o, label: o }))}
          onChange={(v) => onChosen({ ...chosen, [s.key]: v })}
        />
      ))}
      {Object.values(chosen).some(Boolean) ? (
        <button type="button" className="v2-btn v2-btn-ghost" onClick={() => onChosen({})}>
          {t('insight.filter.reset')}
        </button>
      ) : null}
    </div>
  );
}

/** A row's first column when it sorts by words (a machine, a name), else the row's search text. */
function firstWords<R>(t: TableProps<R>, row: R): string {
  const v = t.columns[0]?.sortBy?.(row);
  return typeof v === 'string' && v.trim() ? v : t.text(row);
}

/** A row's action cell: its expand button and the button that opens it in the drawer. */
function RowActions<R>({
  t,
  row,
  open,
  onToggle,
}: {
  t: TableProps<R>;
  row: R;
  open: boolean;
  onToggle: () => void;
}) {
  const name = rowName(row, t.rowKey, t.rowLabel, (r) => firstWords(t, r));
  return (
    <td className="v2-row-action">
      {t.action ? <span className="v2-row-buttons">{t.action(row)}</span> : null}
      {t.expand ? <ExpandButton name={name} open={open} onToggle={onToggle} /> : null}
      {t.onOpen ? (
        <RowOpenButton word={t.words.open} name={name} onOpen={() => t.onOpen?.(row)} />
      ) : null}
    </td>
  );
}

/** What a row wears for the sheets: selected, worst, in the half-the-loss cut, opens something, and its band. */
const rowMarks = <R,>(t: TableProps<R>, row: R, worst: boolean, band: number) => ({
  'data-selected': t.rowKey(row) === t.selected,
  'data-worst': worst || undefined,
  'data-cut': t.cut?.has(t.rowKey(row)) || undefined,
  'data-opens': t.onOpen ? '' : undefined,
  'data-band': band,
  'data-subtotal': t.subtotal?.(row) || undefined,
});

/** One row, and under it its detail when the reader has opened it. */
/** A cell's class: the number face for a numeric column, and the summary band for a kit-added summary column. */
const cellClass = (c: { numeric?: boolean; summary?: boolean }): string | undefined =>
  [c.numeric ? 'v2-num-cell' : '', c.summary ? 'v2-summary' : ''].filter(Boolean).join(' ') ||
  undefined;

/** A cell's marks: its column's name (the label a phone card prints beside it), its status, and its rhythm marks. */
const cellAttrs = <R,>(c: Column<R>, row: R, rhythm: Rhythm) => ({
  'data-label': c.label || undefined,
  'data-status': c.status?.(row),
  ...cellMarks(rhythm, c.key),
});

function DataRow<R>({
  t,
  row,
  i,
  reflow,
  largest,
  pill,
  worst,
  looks,
  rhythm,
}: {
  t: TableProps<R>;
  row: R;
  i: number;
  rhythm: Rhythm;
  reflow: boolean;
  largest: number;
  pill?: TakeawayData;
  worst: boolean;
  looks: Looks<R>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr
        className={reflow ? MOTION.reflow : undefined}
        style={{ ['--v2-i' as string]: i }}
        {...rowMarks(t, row, worst, rhythm.bands[i] ?? 0)}
        onClick={t.onOpen && (() => t.onOpen?.(row))}
      >
        {t.columns.map((c) => (
          <td key={c.key} className={cellClass(c)} {...cellAttrs(c, row, rhythm)}>
            {c.meaning ? (
              <MeasureCell
                column={c}
                row={row}
                largest={largest}
                pill={worst ? pill : undefined}
                top={looks.ranked === c.key && looks.top.has(row)}
              />
            ) : (
              <LookCell column={c} row={row} looks={looks} />
            )}
          </td>
        ))}
        <RowActions t={t} row={row} open={open} onToggle={() => setOpen((o) => !o)} />
      </tr>
      {t.expand && open ? (
        <tr className="v2-expand-row">
          <td colSpan={t.columns.length + 1}>{t.expand(row)}</td>
        </tr>
      ) : null}
    </>
  );
}

/** One page of rows; each opens the drawer, by a click anywhere on it or by its action button. */
function TableRows<R>({
  t,
  rows,
  changes,
  worst,
  fold,
  onUnfold,
  sorted,
}: {
  t: TableProps<R>;
  rows: R[];
  changes: number;
  worst?: R;
  fold?: Fold;
  onUnfold: () => void;
  /** The column the reader sorted by, which then decides the marked top rows. */
  sorted?: string;
}) {
  const m = measureOf(t.columns)?.meaning;
  const counted = t.subtotal ? t.rows.filter((row) => !t.subtotal?.(row)) : t.rows;
  const looks = looksOf(t.columns, counted, sorted);
  const largest = m ? Math.max(...counted.map(m.value)) : 0;
  const pill = t.takeaway?.tone === 'loss' || t.takeaway?.tone === 'risk' ? t.takeaway : undefined;
  const shown = fold ? rows.slice(0, fold.at) : rows;
  const rhythm = rhythmOf(t.columns, t.rows, shown);
  return (
    <tbody key={changes}>
      {shown.map((row, i) => (
        <DataRow
          key={t.rowKey(row)}
          t={t}
          row={row}
          i={i}
          rhythm={rhythm}
          reflow={changes > 0}
          largest={largest}
          pill={pill}
          worst={worst !== undefined && row === worst}
          looks={looks}
        />
      ))}
      {fold ? (
        <FoldRow
          columns={t.columns.length}
          hidden={fold.hidden}
          within={fold.within}
          onShow={onUnfold}
        />
      ) : null}
    </tbody>
  );
}

/** The table's total: one cell per column, the action cell empty; a footer, so never sorted, ranked or folded. */
function TotalFoot<R>({ columns, cells }: { columns: Column<R>[]; cells: ReactNode[] }) {
  return (
    <tfoot>
      <tr className="v2-total">
        {cells.map((cell, i) => (
          <td
            key={columns[i]?.key ?? i}
            className={columns[i]?.numeric ? 'v2-num-cell' : undefined}
          >
            {cell}
          </td>
        ))}
        <td className="v2-row-action" />
      </tr>
    </tfoot>
  );
}

/**
 * A v2 table: search, filter chips, sort on the columns that matter, every row in its own scroll, a sticky header, numbers right
 * in tabular figures. A row opens the drawer (click it, or its action from the keyboard); the action shows on hover.
 * When a filter, a sort or a search changes the rows, they re-flow in.
 */
/** The table as drawn: when its screen wired no row action, a row opens the thing it names, in the drawer. */
function useRowOpen<R>(table: TableProps<R>): TableProps<R> {
  const open = useContext(EntityOpenContext);
  const opens = useContext(EntityOpensContext);
  const { t } = useTranslation();
  // A table with no rows at all says so plainly; "Nothing matches this filter" is for a filter that hid them (29 Dec sweep).
  const given =
    table.rows.length === 0
      ? { ...table, words: { ...table.words, noResults: t('analytics.table.empty') } }
      : table;
  // A row whose thing this login may not open gets no Open button (link check, 30 Dec).
  const ref = (row: R) => {
    const found = entityOfRow(row);
    return found && opens(found) ? found : null;
  };
  if (given.onOpen || !given.rows.some((row) => ref(row))) return given;
  return {
    ...given,
    words: { ...given.words, open: given.words.open ?? t('v2m.open') },
    onOpen: (row) => {
      const found = ref(row);
      if (found) open(found);
    },
  };
}

/** The quiet line that says why some rows are shaded; nothing when no row is. */
function CutNote({ cut, note }: { cut?: ReadonlySet<string>; note?: string }) {
  return cut?.size && note ? <p className="v2-sub v2-cut-note">{note}</p> : null;
}

/** A headed table with no search (short, or none asked), chips, dropdowns, aside or sub has nothing for its bar. */
function bareBar<R>(p: TableProps<R>, small: boolean): boolean {
  const noSearch = small || !p.words.search;
  return Boolean(
    p.headed && noSearch && !p.filters.length && !p.selects?.length && !p.aside && !p.words.sub,
  );
}

/** The table's bar: its title, search, dropdown filters on the same line, and chips. */
function Bar<R>({
  t,
  ask,
  small,
}: {
  t: TableProps<R>;
  ask: ReturnType<typeof useTable<R>>['ask'];
  small: boolean;
}) {
  return (
    <TableBar
      title={t.headed ? '' : t.words.title}
      sub={t.words.sub}
      aside={t.aside}
      search={t.words.search}
      query={ask.query}
      onQuery={ask.onQuery}
      chips={t.filters}
      chip={ask.chip}
      onChip={ask.onChip}
      hideSearch={small || !t.words.search}
      filters={
        t.selects?.length ? (
          <Selects selects={t.selects} rows={t.rows} chosen={ask.chosen} onChosen={ask.onChosen} />
        ) : null
      }
    />
  );
}

/**
 * On a phone a row reads as a card (Nimish, 30 Dec): its name and buttons on top, each other value under its column's
 * name, so nothing scrolls sideways and no pinned button covers a column (rhythm.css 39). Two columns already fit a
 * phone as rows. A ranking, share or figures table keeps its scrolling rows: its numbers are compared down a column,
 * many rows to a screen. That is a table with a measure (ranked worst first, barred, folded), a "#" rank first, a share column (a `cut`
 * is given: running share and shaded half-the-total rows), three or more number columns, more than seven columns, or quarter summaries.
 */
function asCards<R>({
  columns,
  cut,
  phoneRows,
}: Pick<TableProps<R>, 'columns' | 'cut' | 'phoneRows'>): boolean {
  const numbers = columns.filter((c) => c.numeric).length;
  const ranks =
    columns.some((c) => c.meaning || c.summary) ||
    cut !== undefined ||
    columns[0]?.label.trim() === '#' ||
    phoneRows;
  return columns.length >= 3 && columns.length <= 7 && numbers <= 2 && !ranks;
}

/** A table with no rows at all and an `empty` word: its title and that one line (rhythm.css 40). */
const EMPTY_ICON = 'inbox' as const;
function EmptyTable<R>({ t: table, empty }: { t: TableProps<R>; empty: string }) {
  const { words } = table;
  return (
    <section className="v2-card v2-table-card" data-empty aria-label={words.title}>
      {table.headed ? null : (
        <div className="v2-table-bar">
          <div>
            <h2 className="v2-h2">{words.title}</h2>
            {words.sub ? <p className="v2-sub">{words.sub}</p> : null}
          </div>
          {table.aside}
        </div>
      )}
      <p className="v2-empty-line" role="status">
        <Icon name={EMPTY_ICON} size={18} />
        <span>{empty}</span>
      </p>
    </section>
  );
}

export function DataTable<R>(given: TableProps<R>) {
  const props = useRowOpen(given);
  const { words, columns } = props;
  const { view, drawMore, changes, ask, fold, unfold, worst } = useTable(props);
  const small = isSmall(props.rows.length);
  const box = useRef<HTMLDivElement>(null);
  useKeptScrollTop(box, slotOf(words.title), view.rows.length > 0);
  if (props.rows.length === 0 && words.empty) return <EmptyTable t={props} empty={words.empty} />;
  return (
    <section className="v2-card v2-table-card" aria-label={words.title}>
      {bareBar(props, small) ? null : <Bar t={props} ask={ask} small={small} />}
      {props.takeaway ? <Takeaway data={props.takeaway} /> : null}
      <div className="v2-table-scroll" ref={box}>
        <table className="v2-table" data-cards={asCards(props) || undefined}>
          <TableHead columns={columns} sort={ask.sort} onSort={ask.onSort} />
          <TableRows
            t={props}
            rows={view.rows}
            changes={changes}
            worst={worst}
            fold={fold}
            onUnfold={unfold}
            sorted={ask.sort?.key}
          />
          {props.total ? <TotalFoot columns={columns} cells={props.total} /> : null}
        </table>
        {drawMore ? <MoreRows more loading={false} onNext={drawMore} /> : null}
        <CutNote cut={props.cut} note={props.cutNote} />
        <div role="status">
          {view.total === 0 ? <p className="v2-no-results">{words.noResults}</p> : null}
        </div>
      </div>
      {small ? null : (
        <TableCount text={fill(words.showing, { total: INDIAN.format(view.total) })} />
      )}
      {props.more}
    </section>
  );
}
