/* eslint-disable i18next/no-literal-string -- icon names and typed unions only; every visible word comes in as a prop or t() */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { fill } from '../../i18n/fill.js';
import type { Column } from './data-table.js';
import { Icon } from './icons.js';
import { KeyPill } from './key-pill.js';
import { barOf, type SortDir } from './table-model.js';
import {
  BAR_COLUMNS,
  catOf,
  marks,
  scaled,
  tidyCell,
  topIndexes,
  type ColumnLook,
} from './table-look.js';
import type { TakeawayData } from './takeaway.js';

export type SortState = { key: string; dir: SortDir };
type HeadColumn = { key: string; label: string; numeric?: boolean; sortBy?: unknown };

/** The sticky header: a sortable column is a button that says its order; numbers head right. */
export function TableHead({
  columns,
  sort,
  onSort,
}: {
  columns: HeadColumn[];
  sort?: SortState;
  onSort: (sort: SortState) => void;
}) {
  return (
    <thead>
      <tr>
        {columns.map((c) => {
          const on = sort?.key === c.key;
          const aria = on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined;
          return (
            <th
              key={c.key}
              scope="col"
              aria-sort={aria}
              className={c.numeric ? 'v2-num-head' : undefined}
              data-wrap={c.label.length > 14 || undefined}
            >
              {c.sortBy ? (
                <button
                  type="button"
                  className="v2-sort"
                  data-on={on}
                  onClick={() =>
                    onSort({ key: c.key, dir: on && sort.dir === 'desc' ? 'asc' : 'desc' })
                  }
                >
                  {c.label}
                  <Icon name="sort" size={12} />
                </button>
              ) : (
                c.label
              )}
            </th>
          );
        })}
        <th scope="col" className="v2-row-action" />
      </tr>
    </thead>
  );
}

/**
 * How many rows the table holds, under it (Bhaven's review row 33: no page buttons; every row scrolls inside the
 * table). Nothing when there is nothing to say.
 */
export function TableCount({ text }: { text: string }) {
  return text ? (
    <div className="v2-pager">
      <span className="v2-num">{text}</span>
    </div>
  ) : null;
}

/** The table's title, with its one quiet line when it has one. */
function TableTitle({ title, sub }: { title: string; sub?: string }) {
  return sub ? (
    <div>
      <h2 className="v2-h2">{title}</h2>
      <p className="v2-sub">{sub}</p>
    </div>
  ) : (
    <h2 className="v2-h2">{title}</h2>
  );
}

/** The table's title, its search and its filter chips (one chosen at a time). */
export function TableBar({
  title,
  sub,
  aside,
  search,
  query,
  onQuery,
  chips,
  chip,
  onChip,
  hideSearch = false,
  end,
}: {
  /** Empty when the page above already heads the table. */
  title: string;
  /** One quiet line under the title (a count, a total). */
  sub?: string;
  /** Something beside the title: the control that opens the rows behind the table's figure. */
  aside?: ReactNode;
  search: string;
  query: string;
  onQuery: (query: string) => void;
  chips: { key: string; label: string }[];
  chip: string;
  onChip: (key: string) => void;
  /** A list the server cannot search yet has no search box, rather than one that does nothing. */
  hideSearch?: boolean;
  /** The table's own buttons (add, download): at the bar's far end, never on the table's top line (Nimish, 21 Dec). */
  end?: ReactNode;
}) {
  return (
    <div className="v2-table-bar">
      {title ? <TableTitle title={title} sub={sub} /> : null}
      {aside}
      {hideSearch ? null : (
        <label className="v2-table-search">
          <Icon name="search" />
          <input
            type="search"
            aria-label={search}
            placeholder={search}
            value={query}
            onChange={(e) => onQuery(e.target.value)}
          />
        </label>
      )}
      <div className="v2-chips">
        {chips.map((f) => (
          <button
            key={f.key}
            type="button"
            className="v2-chip"
            aria-pressed={f.key === chip}
            onClick={() => onChip(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>
      {end ? <div className="v2-table-end">{end}</div> : null}
    </div>
  );
}

/** The table's measure column, when a screen declared one (ticket 620). */
export const measureOf = <R,>(columns: Column<R>[]) => columns.find((c) => c.meaning);

/** A column's look: the declared one, else the measure's (worse when high: a loss; when low: a gain). */
export const lookOf = <R,>(c: Column<R>): ColumnLook | undefined =>
  c.look ?? (c.meaning ? (c.meaning.worse === 'high' ? 'loss' : 'gain') : undefined);

const numberOf = <R,>(c: Column<R>, row: R): number => {
  const v = c.meaning ? c.meaning.value(row) : c.sortBy?.(row);
  return typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN;
};

/** What a table needs to colour its cells (ADR 0061): each scaled column's largest value, the ranked column and its top rows, and bars or tints. */
export type Looks<R> = {
  largest: Record<string, number>;
  ranked?: string;
  top: Set<R>;
  tint: boolean;
};

/**
 * The looks of a table over `rows` (all of them for `DataTable`, the page for `PagedTable`). The ranked column is the
 * chosen sort's, else the measure's, else the first coloured column the rows already run down, else the first coloured
 * one; its top rows are marked only when that column has a coloured meaning.
 */
export function looksOf<R>(columns: Column<R>[], rows: R[], sorted?: string): Looks<R> {
  const toned = columns.filter((c) => c.numeric && scaled(lookOf(c)));
  const largest = Object.fromEntries(
    toned.map((c) => [
      c.key,
      Math.max(0, ...rows.map((r) => numberOf(c, r)).filter(Number.isFinite)),
    ]),
  );
  const coloured = toned.filter((c) => marks(lookOf(c)));
  // Untouched, a table is ranked by the coloured column its rows already run down (the engine's order).
  const downward = (c: Column<R>) =>
    rows.every((r, i) => i === 0 || !(numberOf(c, r) > numberOf(c, rows[i - 1] as R)));
  const key =
    sorted ?? columns.find((c) => c.meaning)?.key ?? (coloured.find(downward) ?? coloured[0])?.key;
  const by = columns.find((c) => c.key === key);
  const ranked = by && by.numeric && marks(lookOf(by)) ? by : undefined;
  const top = ranked
    ? new Set([...topIndexes(rows.map((r) => numberOf(ranked, r)))].map((at) => rows[at] as R))
    : new Set<R>();
  return { largest, ranked: ranked?.key, top, tint: toned.length > BAR_COLUMNS };
}

/** Text longer than this shows only its highlight until asked for the rest (ADR 0065). */
export const LONG_TEXT = 80;

/** A long text's lead: the words before its first colon, when they are short enough to be a heading. */
export const leadOf = (text: string): string | undefined => {
  const at = text.indexOf(': ');
  return at > 0 && at <= 60 ? text.slice(0, at) : undefined;
};

/**
 * A long text cell: its lead (else one clamped line) and a "Details" button that opens the rest in place. The button
 * never opens the row's drawer.
 */
function LongText({ text }: { text: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const lead = leadOf(text);
  return (
    <div className="v2-longtext">
      <span className={open || lead ? undefined : 'v2-longtext-clamp'}>
        {lead ? (
          <>
            <strong>{lead}</strong>
            <span hidden={!open}>{text.slice(lead.length)}</span>
          </>
        ) : (
          text
        )}
      </span>
      <button
        type="button"
        className="v2-longtext-more"
        aria-expanded={open}
        onClick={(e) => (e.stopPropagation(), setOpen((o) => !o))}
      >
        {t(open ? 'insight.text.less' : 'insight.text.more')}
      </button>
    </div>
  );
}

/** A cell of words drawn its own way: long text folded, a category word as a pill in its fixed colour. */
function wordsCell(content: ReactNode, look: ColumnLook | undefined) {
  if (typeof content !== 'string') return null;
  if (content.length > LONG_TEXT) return <LongText text={content} />;
  return look === 'category' && /\p{L}/u.test(content) ? (
    <KeyPill text={content} tone="neutral" cat={catOf(content)} />
  ) : null;
}

/**
 * Any cell but a measure's, coloured by its column's look: a category word as a pill in its fixed colour; a number
 * with a meaning on a bar (or a tint, in a wide table) scaled to its column, its colour strong on the ranked column's
 * top rows. A cell that holds an element (a chip, a button) is left as it is. No raw float prints (`tidyCell`).
 */
export function LookCell<R>({
  column,
  row,
  looks,
}: {
  column: Column<R>;
  row: R;
  looks: Looks<R>;
}) {
  const look = lookOf(column);
  const content = tidyCell(column.cell(row), column.unit);
  const words = wordsCell(content, look);
  if (words) return words;
  const bare = typeof content === 'string' || typeof content === 'number';
  if (!column.numeric || !scaled(look) || !bare) return content;
  const top = looks.ranked === column.key && looks.top.has(row) ? '' : undefined;
  const share = barOf(numberOf(column, row), looks.largest[column.key] ?? 0);
  if (looks.tint)
    return (
      <span
        className="v2-celltint"
        data-tone={look}
        data-top={top}
        style={{ ['--v2-share' as string]: share.toFixed(2) }}
      >
        {content}
      </span>
    );
  return (
    <span className="v2-cellbar" data-tone={look} data-top={top}>
      {content}
      <span className="v2-cellbar-track" aria-hidden="true">
        <span style={{ width: `${(share * 100).toFixed(1)}%` }} />
      </span>
    </span>
  );
}

/** A measure cell: the number, a bar as long as its share of the largest (or the target), and the worst row's tag. */
export function MeasureCell<R>({
  column,
  row,
  largest,
  pill,
  top,
}: {
  column: Column<R>;
  row: R;
  largest: number;
  pill?: TakeawayData;
  /** One of the ranked column's top rows (ADR 0061): its number and bar take the meaning's colour. */
  top?: boolean;
}) {
  const m = column.meaning;
  if (!m) return tidyCell(column.cell(row), column.unit);
  const share = barOf(m.value(row), largest, m.target?.value);
  return (
    <>
      <span className="v2-cellbar" data-tone={lookOf(column)} data-top={top ? '' : undefined}>
        {tidyCell(column.cell(row), column.unit)}
        <span className="v2-cellbar-track" aria-hidden="true">
          <span style={{ width: `${(share * 100).toFixed(1)}%` }} />
        </span>
      </span>
      {pill ? <KeyPill text={pill.tag} tone={pill.tone} /> : null}
    </>
  );
}

/** A row's expand button: says whether the row is open; never opens the drawer. */
export function ExpandButton({
  name,
  open,
  onToggle,
}: {
  name: string;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className="v2-icon-btn"
      aria-expanded={open}
      aria-label={fill(t('insight.expand'), { name })}
      onClick={(e) => (e.stopPropagation(), onToggle())}
    >
      <Icon name="chevronDown" />
    </button>
  );
}

/** The folded tail of a table: one line that shows the rest. */
export function FoldRow({
  columns,
  hidden,
  within,
  onShow,
}: {
  columns: number;
  hidden: number;
  within: boolean;
  onShow: () => void;
}) {
  const { t } = useTranslation();
  return (
    <tr>
      <td colSpan={columns + 1}>
        <button type="button" className="v2-fold" onClick={onShow}>
          {fill(t(within ? 'insight.fold.within' : 'insight.fold.more'), { n: hidden })}
        </button>
      </td>
    </tr>
  );
}

/**
 * Brings the next rows in as the reader nears the end of the rows drawn, inside the table's own scroll (Bhaven's review
 * row 33): a quiet marker under the rows that the browser reports once it scrolls into view. A button does the same
 * for a keyboard. Nothing once every row is in.
 */
export function MoreRows({
  more,
  loading,
  onNext,
  label,
}: {
  more: boolean;
  loading: boolean;
  onNext: () => void;
  /** The button's words; the kit's "Show more rows" when the screen names none. */
  label?: string;
}) {
  const { t } = useTranslation();
  const mark = useRef<HTMLDivElement>(null);
  // The latest ask, read when the marker comes into view: an observer made before a new search or filter was drawn
  // must not ask for the next page of the old list.
  const next = useRef(onNext);
  useLayoutEffect(() => {
    next.current = onNext;
  });
  useEffect(() => {
    const node = mark.current;
    if (!node || !more || loading || typeof IntersectionObserver === 'undefined') return;
    // Watched against the table's own scroll, not the window: the rows scroll inside the table, which may sit below
    // the fold. A little early (100 px), so the next rows are there by the time the reader reaches the end.
    const seen = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) next.current();
      },
      { root: node.closest('.v2-table-scroll'), rootMargin: '0px 0px 100px 0px' },
    );
    seen.observe(node);
    return () => seen.disconnect();
  }, [more, loading]);
  if (!more) return null;
  return (
    <div ref={mark} className="v2-table-next">
      <button
        type="button"
        className="v2-btn v2-btn-ghost v2-btn-small"
        disabled={loading}
        onClick={onNext}
      >
        {label ?? t('v2p.more')}
      </button>
    </div>
  );
}
