/* eslint-disable i18next/no-literal-string -- icon names, ids and paths only; every visible word goes through t() */
import { useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Icon } from '../../../ui/v2/icons.js';
import './today.css';
import { KpiCard, type KpiData } from '../../../ui/v2/kpi-card.js';
import { OpenSearchContext } from '../../../ui/v2/shell.js';
import { ACTION_CENTER_PATH } from '../../analytics/groups.js';
import { TEAM_FOCUS_PATH } from './banners.js';
import type { DashboardModel } from './model.js';

/**
 * The top of Today, as Bhaven's review laid it out (rows 2, 5, 6, 14 and 20): the search as the page's lead, the date
 * and time beside it, the machines down right now in one line, then three cards that each open their own page and the
 * way to the live status of every machine.
 */

/** The clock beside the search: the plant's date and time, to the minute. */
function Now() {
  const { t, i18n } = useTranslation();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const when = new Intl.DateTimeFormat(i18n.language === 'gu' ? 'gu-IN' : 'en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(now);
  return (
    <time className="v2-sub v2-num today-now" dateTime={now.toISOString()}>
      {t('review.today.now', { when })}
    </time>
  );
}

/** The search as the page's lead (row 2): it opens the same search as the header and Ctrl K. */
export function HeroSearch() {
  const { t } = useTranslation();
  const open = useContext(OpenSearchContext);
  return (
    <div className="today-hero">
      {open ? (
        <button type="button" className="today-search" onClick={open}>
          <Icon name="search" size={20} />
          <span className="today-search-text">{t('review.today.search')}</span>
          <kbd className="today-search-key">{t('review.today.searchKey')}</kbd>
        </button>
      ) : null}
      <Now />
    </div>
  );
}

type DownRow = NonNullable<DashboardModel['down']>['rows'][number];

/** A machine's code opens the machine's page (ADR 0085); a ticket on no known machine opens the ticket. */
const downHref = (row: DownRow) => {
  const machine = row.machine.find((seg) => seg.entity)?.text;
  return machine ? `/analytics/machines/${encodeURIComponent(machine)}` : row.href;
};

/** The machines stopped on an open breakdown, in one line (row 14); each code opens its machine's page. */
export function DownLine({ down }: { down: DashboardModel['down'] }) {
  const { t } = useTranslation();
  if (down === null) return null;
  if (down.count === 0)
    return (
      <p className="today-down" data-state="none" role="status">
        <Icon name="check" size={16} />
        {t('review.today.down.none')}
      </p>
    );
  const more = down.count - down.rows.length;
  return (
    <p className="today-down" data-state="down" aria-label={t('review.today.down.aria')}>
      <Icon name="stop" size={16} />
      <strong>
        {down.count === 1 ? t('review.today.down.one') : t('review.today.down', { n: down.count })}
      </strong>
      {down.rows.map((row) => (
        <Link key={row.id} to={downHref(row)} className="v2-ref" title={row.hours}>
          {row.machine.map((seg) => seg.text).join(' ')}
        </Link>
      ))}
      {more > 0 ? <span className="v2-sub">{t('review.today.down.more', { n: more })}</span> : null}
    </p>
  );
}

/** What the three cards count: null when it could not be read, so the card says so rather than showing 0. */
export type TopCounts = {
  actionCenter: number | null;
  pm: { count: number; days: number } | null | undefined;
  teamFocus: number | null;
};

const NONE = '—';

function card(
  id: string,
  icon: KpiData['icon'],
  value: number | null,
  words: { label: string; meaning: string; more: string; open: string; href: string },
): KpiData {
  return {
    id: `today.${id}`,
    label: words.label,
    icon,
    value: value === null ? NONE : String(value),
    delta: { text: '', up: false, good: false, flat: true },
    period: '',
    meaning: words.meaning,
    more: words.more,
    link: { href: words.href, label: words.open },
  };
}

/** Action Center, upcoming PM and Team Focus as three cards, each a link to its page (row 5). */
export function TopCards({ counts, pm }: { counts: TopCounts; pm: boolean }) {
  const { t } = useTranslation();
  const open = t('review.today.open');
  const cards = [
    card('action-center', 'decision', counts.actionCenter, {
      label: t('review.today.ac'),
      meaning: t('review.today.ac.meaning'),
      more: t('review.today.ac.more'),
      open,
      href: ACTION_CENTER_PATH,
    }),
    ...(pm
      ? [
          card('pm', 'wrench', counts.pm?.count ?? null, {
            label: t('review.today.pm'),
            meaning: t('review.today.pm.meaning', { n: counts.pm?.days ?? 0 }),
            more: t('review.today.pm.more'),
            open,
            href: '/analytics/pm-dates',
          }),
        ]
      : []),
    card('team-focus', 'people', counts.teamFocus, {
      label: t('review.today.tf'),
      meaning: t('review.today.tf.meaning'),
      more: t('review.today.tf.more'),
      open,
      href: TEAM_FOCUS_PATH,
    }),
  ];
  return (
    <section className="today-top" aria-label={t('review.today.top')}>
      {cards.map((kpi) => (
        <KpiCard key={kpi.id} kpi={kpi} />
      ))}
    </section>
  );
}

/** The way to the live status of every machine (row 6): the desk's Live board. */
export function LiveLink() {
  const { t } = useTranslation();
  return (
    <Link to="/desk/board" className="today-live">
      <Icon name="tv" size={18} />
      {t('review.today.live')}
      <Icon name="chevronRight" size={14} />
    </Link>
  );
}
