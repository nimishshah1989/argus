/* eslint-disable i18next/no-literal-string -- class names, keys and route ids only; every visible word goes through t() */
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../../../ui/v2/button.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { DatesTable } from './Table.js';
import {
  CARDS,
  cardRowsOf,
  firstView,
  LIST_ANCHOR,
  PM_DATES_HREF,
  rowsOf,
  VIEWS,
  type Card,
  type PmDate,
  type Scope,
  type View,
} from './model.js';

/** How long the list wears its highlight after a card brought it into view. */
const FLASH_MS = 1600;

/**
 * A link inside the page to the page itself (a headline card, a result tile) changes the list in place: no reload,
 * a history entry so Back undoes it, and the list it opens scrolls into view (Bhaven PM2). Other links are left alone.
 */
export function useInPageLinks(): (event: MouseEvent) => void {
  const navigate = useNavigate();
  return (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element).closest?.('a[href]');
    if (!(anchor instanceof HTMLAnchorElement)) return;
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin || url.pathname !== PM_DATES_HREF) return;
    event.preventDefault();
    navigate(`${url.pathname}${url.search}${url.hash}`);
  };
}

const isCard = (value: string | null): value is Card =>
  (CARDS as readonly string[]).includes(value ?? '');

/** The list scrolls into view and is marked for a moment whenever a link asks for it by its anchor. */
function useArrival(): { ref: React.RefObject<HTMLElement | null>; flash: boolean } {
  const { key, hash } = useLocation();
  const ref = useRef<HTMLElement | null>(null);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (hash !== `#${LIST_ANCHOR}`) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    ref.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    setFlash(true);
    const done = window.setTimeout(() => setFlash(false), FLASH_MS);
    return () => window.clearTimeout(done);
  }, [key, hash]);
  return { ref, flash };
}

/** The filter a card put on: its name and count, and the way back to every list. */
function CardFilter({ card, n, onClear }: { card: Card; n: number; onClear: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="v2-pmd-pills" role="status">
      <span className="v2-sub">{t('pmdates.card.showing')}</span>
      <KeyPill text={t('pmdates.view', { name: t(`pmdates.fig.${card}`), n })} tone="plan" />
      <Button tier="tertiary" small icon="close" onClick={onClear}>
        {t('pmdates.card.clear')}
      </Button>
    </div>
  );
}

/**
 * The lists of PM dates: a headline card's own rows when one was chosen (with the filter shown and a way to take it
 * off), else the chosen list of the six. Its anchor is where the cards land.
 */
export function DateLists({
  items,
  scope,
  counts,
  openId,
  onOpen,
}: {
  items: readonly PmDate[];
  scope: Scope;
  counts: Record<View, number>;
  openId: string | null;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const { ref, flash } = useArrival();
  const card = params.get('card');
  const asked = params.get('view');
  const view = (VIEWS as readonly string[]).includes(asked ?? '')
    ? (asked as View)
    : firstView(counts);
  const setView = (next: View) => setParams({ view: next }, { replace: true });
  const rows = isCard(card)
    ? cardRowsOf(items, card, scope.today, scope.noticeDays)
    : rowsOf(items, view, scope);
  return (
    <section
      ref={ref}
      id={LIST_ANCHOR}
      className={flash ? 'v2-pmd-head v2-pmd-list v2-pmd-flash' : 'v2-pmd-head v2-pmd-list'}
      aria-label={t('pmdates.views')}
    >
      {isCard(card) ? (
        <CardFilter card={card} n={rows.length} onClear={() => setParams({}, { replace: true })} />
      ) : (
        <>
          <Segmented
            label={t('pmdates.views')}
            options={VIEWS.map((key) => ({
              key,
              label: t('pmdates.view', { name: t(`pmdates.view.${key}`), n: counts[key] }),
            }))}
            value={view}
            onChange={setView}
          />
          <p className="v2-sub">{t(`pmdates.view.${view}.sub`)}</p>
        </>
      )}
      <DatesTable rows={rows} today={scope.today} onOpen={onOpen} openId={openId} />
    </section>
  );
}
