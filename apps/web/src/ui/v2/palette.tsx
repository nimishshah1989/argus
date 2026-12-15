import { Fragment, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { filterEntries, type PaletteEntry, type PaletteFind } from './palette-match.js';

function Options({
  shown,
  at,
  listId,
  setActive,
  onPick,
  pending,
}: {
  shown: readonly PaletteEntry[];
  at: number;
  /** The plant is still being asked: an empty list says "Looking", not "Nothing matches". */
  pending: boolean;
  listId: string;
  setActive: (i: number) => void;
  onPick: (to: string) => void;
}) {
  const { t } = useTranslation();
  // Headings only once the plant's own things are listed: a list of pages alone needs none.
  const headed = shown.some((row) => row.group !== undefined);
  useEffect(() => {
    document.getElementById(`${listId}-${at}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [at, listId]);
  return (
    <>
      <ul
        id={listId}
        role="listbox"
        aria-label={t('ashell.search.results')}
        className="v2-pal-list"
      >
        {shown.map((row, i) => (
          <Fragment key={`${row.to}|${row.hint}|${row.text}`}>
            {headed && row.group !== shown[i - 1]?.group ? (
              <li role="presentation" className="v2-pal-group">
                {row.group ?? t('ashell.search.pages')}
              </li>
            ) : null}
            <li
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === at}
              data-active={i === at}
              data-group={row.group ? 'found' : undefined}
              onMouseMove={() => setActive(i)}
              onClick={() => onPick(row.to)}
            >
              <span className="v2-pal-text">{row.text}</span>
              <span className="v2-pal-hint">{row.hint}</span>
            </li>
          </Fragment>
        ))}
      </ul>
      <div role="status">
        {shown.length === 0 ? (
          <p className="v2-pal-none">
            {t(pending ? 'ashell.search.looking' : 'ashell.search.none')}
          </p>
        ) : null}
      </div>
    </>
  );
}

/** How long the box waits after the last key before asking the plant. */
const FIND_DELAY_MS = 150;

/**
 * What the plant holds for the typed text. Asked a moment after the last key; an answer to an older text is dropped.
 * While the answer for the text on screen is on its way the last answer stays listed (no flicker) and `pending` is
 * true. A failed ask finds nothing: the pages still filter, so the search keeps working offline.
 */
function useFound(find: PaletteFind | undefined, query: string) {
  const q = query.trim();
  const [found, setFound] = useState<{ q: string; rows: PaletteEntry[] }>({ q: '', rows: [] });
  useEffect(() => {
    if (!find || q === '') return;
    let stale = false;
    const settle = (rows: PaletteEntry[]) => (stale ? undefined : setFound({ q, rows }));
    const timer = window.setTimeout(() => {
      find(q).then(settle, () => settle([]));
    }, FIND_DELAY_MS);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [find, q]);
  const asked = find !== undefined && q !== '';
  return { rows: asked ? found.rows : [], pending: asked && found.q !== q };
}

type PaletteProps = {
  entries: readonly PaletteEntry[];
  /** Asks the plant for what matches; without it the search lists pages only. */
  find?: PaletteFind;
  onPick: (to: string) => void;
  onClose: () => void;
};

/**
 * What the box holds and does: the typed text, the rows it lists (the plant's, then the pages), the active row, and
 * the keys. Enter pressed before the plant answered ("32", Enter) opens the top hit as soon as it is known.
 */
function usePalette({ entries, find, onPick, onClose }: PaletteProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const { rows: found, pending } = useFound(find, query);
  const shown = useMemo(
    () => [...found, ...filterEntries(entries, query)],
    [found, entries, query],
  );
  const at = Math.min(active, Math.max(shown.length - 1, 0));
  const wanted = useRef(false);
  useEffect(() => {
    if (pending || !wanted.current) return;
    wanted.current = false;
    if (shown[0]) onPick(shown[0].to);
  }, [pending, shown, onPick]);

  const onKey = (e: KeyboardEvent) => {
    const last = shown.length - 1;
    if (e.key === 'Enter') {
      e.preventDefault(); // or the control that gets focus next would be pressed by this same key
      if (pending) wanted.current = true;
      else if (shown[at]) onPick(shown[at].to);
    } else if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') setActive(at >= last ? 0 : at + 1);
    else if (e.key === 'ArrowUp') setActive(at <= 0 ? last : at - 1);
    if (e.key !== 'Enter' && ['Escape', 'ArrowDown', 'ArrowUp', 'Tab'].includes(e.key))
      e.preventDefault();
  };
  const type = (text: string) => {
    setQuery(text);
    setActive(0);
    wanted.current = false;
  };
  return { query, type, shown, at, pending, onKey, setActive };
}

/**
 * The search (Ctrl or Cmd K): with `find`, the plant's machines, tickets and people that match, grouped, then the
 * app's own pages: a filter box, arrows to move, Enter to go, Esc or a click
 * outside to close. The box is the dialog's only stop: Tab is held there. The list is a listbox the box controls,
 * and "Nothing matches" is announced when a query leaves no rows.
 */
export function Palette(props: PaletteProps) {
  const { onPick, onClose } = props;
  const { t } = useTranslation();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const { query, type, shown, at, pending, onKey, setActive } = usePalette(props);
  useEffect(() => input.current?.focus(), []);
  return (
    <div className="v2-pal-scrim" onMouseDown={onClose}>
      <div
        className="v2-pal"
        role="dialog"
        aria-modal="true"
        aria-label={t('ashell.search.title')}
        data-testid="shell-palette"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKey}
      >
        <input
          ref={input}
          className="v2-pal-input"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={shown.length ? `${listId}-${at}` : undefined}
          aria-label={t('ashell.search.input')}
          placeholder={t('ashell.search.input')}
          value={query}
          onChange={(e) => type(e.target.value)}
        />
        <Options
          shown={shown}
          at={at}
          pending={pending}
          listId={listId}
          setActive={setActive}
          onPick={onPick}
        />
      </div>
    </div>
  );
}
