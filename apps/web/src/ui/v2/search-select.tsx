import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { searchNeedle, searchScore } from '@uptimo/domain/search';

/**
 * One field for a long list (Bhaven's demo note D7, ADR 0296): tap it, type to narrow the list, pick. It replaces the
 * "Type to search" box over a separate menu. Short lists stay the phone's own menu (`ChoiceControl` decides).
 */

export type SearchOption = { value: string; label: string };
export type SearchGroup = { label: string; options: readonly SearchOption[] };

/** Longer lists than this get the searchable field; shorter ones keep the phone's own menu. */
export const SEARCH_FROM = 13;

/**
 * The options that match the text the way every Uptimo search does (ADR 0353): "VC10" finds VC-10, words in any
 * order, a small typing mistake allowed, the best match first. The chosen one always stays, in its place.
 */
export function matchOptions(
  options: readonly SearchOption[],
  query: string,
  chosen = '',
): SearchOption[] {
  const needle = searchNeedle(query);
  if (needle.plain === '') return [...options];
  const scored = options.flatMap((o, at) => {
    const score = searchScore(needle, [o.label, o.value]);
    return score > 0 || o.value === chosen ? [{ o, at, score }] : [];
  });
  return scored.sort((a, b) => b.score - a.score || a.at - b.at).map((hit) => hit.o);
}

export interface SearchSelectProps {
  id: string;
  /** The field's name for assistive tech when no visible `<label htmlFor>` names it. */
  ariaLabel?: string;
  value: string;
  /** The list, in groups when some sit on top ("Used last"); a plain list otherwise. */
  options: readonly SearchOption[];
  groups?: readonly SearchGroup[];
  onChange: (value: string) => void;
  /** What the empty field says ("Select…", "Any machine"); also the first row, which clears the choice. */
  empty: string;
  /** "No match" under a search that finds nothing. */
  noMatch: string;
  /** Lets a typed word stand as the answer when the list doesn't have it ("Use “Canteen”"). */
  typed?: { label: (text: string) => string };
  className?: string;
  /** The box's own class where a screen styles its fields (the floor's big boxes). */
  inputClassName?: string;
}

type Row = { value: string; label: string; head?: string };

function rowsOf(p: SearchSelectProps, query: string): Row[] {
  const groups = p.groups ?? [{ label: '', options: p.options }];
  const seen = new Set<string>();
  const rows: Row[] = [{ value: '', label: p.empty }];
  for (const group of groups) {
    const shown = matchOptions(group.options, query, p.value).filter((o) => !seen.has(o.value));
    shown.forEach((o, i) => {
      seen.add(o.value);
      rows.push({ ...o, head: i === 0 && group.label ? group.label : undefined });
    });
  }
  const text = query.trim();
  if (p.typed && text && !rows.some((r) => r.label.toLowerCase() === text.toLowerCase()))
    rows.push({ value: text, label: p.typed.label(text) });
  return rows;
}

const labelOf = (p: SearchSelectProps, value: string): string =>
  [...p.options, ...(p.groups ?? []).flatMap((g) => g.options)].find((o) => o.value === value)
    ?.label ?? value;

/** How far a sticky or fixed bar (the header, a page's tab row) reaches down over the box, in px; 0 when nothing covers it. */
function coveredBy(input: HTMLElement): number {
  const box = input.getBoundingClientRect();
  let el: Element | null = document.elementFromPoint(box.left + 8, box.top + 4);
  if (!el || el === input) return 0;
  let bottom = 0;
  for (; el && el !== document.body; el = el.parentElement) {
    const position = getComputedStyle(el).position;
    if (position === 'sticky' || position === 'fixed')
      bottom = Math.max(bottom, el.getBoundingClientRect().bottom);
  }
  return Math.max(0, bottom - box.top);
}

/** Brings the box to the top of the screen, clear of the header and any sticky tab row, so its list has room. */
function lift(input: HTMLElement | null) {
  if (!input) return;
  input.style.scrollMarginTop = '';
  input.scrollIntoView({ block: 'start' });
  const covered = coveredBy(input);
  if (covered === 0) return;
  const margin = Number.parseFloat(getComputedStyle(input).scrollMarginTop) || 0;
  input.style.scrollMarginTop = `${margin + covered + 8}px`;
  input.scrollIntoView({ block: 'start' });
}

/** Room under the field above the phone's keyboard, so the list never hides under it. */
function useRoom(open: boolean, input: React.RefObject<HTMLInputElement | null>): number {
  const [room, setRoom] = useState(320);
  useEffect(() => {
    if (!open) return;
    const view = globalThis.visualViewport;
    const measure = () => {
      const box = input.current?.getBoundingClientRect();
      const bottom = view ? view.height + view.offsetTop : globalThis.innerHeight;
      if (box) setRoom(Math.max(160, Math.min(320, bottom - box.bottom - 12)));
    };
    // The keyboard opens after the focus: bring the field to the top, then measure what is left.
    const later = setTimeout(() => {
      lift(input.current);
      measure();
    }, 250);
    measure();
    view?.addEventListener('resize', measure);
    view?.addEventListener('scroll', measure);
    return () => {
      clearTimeout(later);
      view?.removeEventListener('resize', measure);
      view?.removeEventListener('scroll', measure);
    };
  }, [open, input]);
  return room;
}

/** Arrow keys walk the list, Enter picks, Escape closes; anything else types into the search. */
function useKeys(rows: Row[], pick: (row: Row) => void, close: () => void) {
  const [active, setActive] = useState(0);
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      setActive((i) => Math.min(rows.length - 1, Math.max(0, i + step)));
    } else if (event.key === 'Enter' && rows[active]) {
      event.preventDefault();
      pick(rows[active]);
    } else if (event.key === 'Escape') close();
  };
  return { active, setActive, onKeyDown };
}

function OptionRow(p: {
  row: Row;
  id: string;
  active: boolean;
  chosen: boolean;
  onPick: () => void;
}) {
  return (
    <>
      {p.row.head ? (
        <li role="presentation" className="v2-ss-head">
          {p.row.head}
        </li>
      ) : null}
      <li
        id={p.id}
        role="option"
        aria-selected={p.chosen}
        data-value={p.row.value}
        data-active={p.active || undefined}
        onMouseDown={(event) => event.preventDefault()}
        onClick={p.onPick}
      >
        {p.row.label}
      </li>
    </>
  );
}

/** The list under the box: the clear row, the (grouped) matches, and "No match" when the search finds nothing. */
function ListBox(p: {
  id: string;
  open: boolean;
  room: number;
  rows: Row[];
  active: number;
  value: string;
  none: string | null;
  onPick: (row: Row) => void;
}) {
  return (
    <ul id={p.id} role="listbox" hidden={!p.open} style={{ maxHeight: p.room }}>
      {p.rows.map((row, i) => (
        <OptionRow
          key={`${row.value}:${i}`}
          row={row}
          id={`${p.id}-${i}`}
          active={i === p.active}
          chosen={row.value === p.value}
          onPick={() => p.onPick(row)}
        />
      ))}
      {p.none ? (
        <li role="presentation" className="v2-ss-none">
          {p.none}
        </li>
      ) : null}
    </ul>
  );
}

export function SearchSelect(p: SearchSelectProps): ReactNode {
  const input = useRef<HTMLInputElement>(null);
  const listId = `${useId()}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  // Every row is in the page, hidden until the box opens, so a reader of the page (or a test) sees the whole list.
  const rows = rowsOf(p, open ? query : '');
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const pick = (row: Row) => {
    p.onChange(row.value);
    close();
  };
  const keys = useKeys(rows, pick, close);
  const room = useRoom(open, input);
  return (
    <div className={`v2-ss ${p.className ?? ''}`}>
      <input
        ref={input}
        id={p.id}
        className={p.inputClassName}
        role="combobox"
        aria-label={p.ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open ? `${listId}-${keys.active}` : undefined}
        autoComplete="off"
        enterKeyHint="done"
        placeholder={p.value ? labelOf(p, p.value) : p.empty}
        value={open ? query : p.value ? labelOf(p, p.value) : ''}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={close}
        onChange={(event) => {
          setQuery(event.target.value);
          // Typing aims Enter at the first match, not the clearing row.
          keys.setActive(event.target.value.trim() ? 1 : 0);
          setOpen(true);
        }}
        onKeyDown={keys.onKeyDown}
      />
      <ListBox
        id={listId}
        open={open}
        room={room}
        rows={rows}
        active={keys.active}
        value={p.value}
        none={open && rows.length === 1 && query.trim() ? p.noMatch : null}
        onPick={pick}
      />
    </div>
  );
}
