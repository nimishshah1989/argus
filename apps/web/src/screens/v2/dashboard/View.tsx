import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { yearsFrom } from '../../../analytics-figures.js';
import { SourceLine } from '../../../ui/v2/domain/detail-parts.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { EntityShell } from '../entity/EntityShell.js';
import { withYears } from './cards.js';
import type { DashboardModel } from './model.js';
import { Cards } from './Parts.js';
import { ResponseCards, type ResponseRead } from './ResponseCards.js';
import { DownLine, LiveLink, Now, TopCards } from './TodayTop.js';

/**
 * What the page reads beside the figures: the upcoming PM count (absent for a login that may not read PM dates, null
 * while it loads or when it failed) and the response and repair averages.
 */
export type TodayReads = {
  pm?: { count: number; days: number } | null | undefined;
  /** The years picker (`YearsChoice`), which reads the figures' years itself. */
  years?: ReactNode;
  response: ResponseRead;
};

/**
 * The averages (3 tiles) and the downtime already saved (1 tile) share one row on a desk, each under its own heading,
 * so the page loses a row of empty space and keeps Bhaven's order (rows 8 and 9).
 */
const PAIRED = new Set(['averages', 'saved']);

const NOTHING_READ: TodayReads = { response: { failed: false } };

/**
 * Today as Bhaven's review laid it out (19 Dec, rows 3 to 17 and 20): the machines down right now in one line, the
 * years with the date and time, three cards that open the Action Center, the upcoming PM and
 * Team Focus, the way to the live status, then the figures: the breakdown overview, the averages, the downtime
 * already saved, the response and repair times, and the breakdown-free band last. What needs you now moved into the
 * Action Center, Team load into Team Focus, and the tickets past their clock to Park for later.
 */
function Body({ model, reads }: { model: DashboardModel; reads: TodayReads }) {
  const years = yearsFrom(useLocation().search);
  const sections = model.sections.map((section) => withYears(section, years));
  const free = sections.filter((section) => section.id === 'free');
  return (
    <>
      <DownLine down={model.down} />
      <div className="today-years">
        {reads.years}
        <Now />
      </div>
      {years !== null ? <YearsNote years={years} /> : null}
      <TopCards counts={{ ...model.counts, pm: reads.pm }} pm={reads.pm !== undefined} />
      <LiveLink />
      {sections
        .filter((section) => section.id !== 'free' && !PAIRED.has(section.id))
        .map((section) => (
          <Cards key={section.id} section={section} />
        ))}
      <div className="today-pair">
        {sections
          .filter((section) => PAIRED.has(section.id))
          .map((section) => (
            <Cards key={section.id} section={section} />
          ))}
      </div>
      <ResponseCards read={reads.response} />
      {free.map((section) => (
        <Cards key={section.id} section={section} />
      ))}
      <SourceLine text={model.source} />
    </>
  );
}

/**
 * Bhaven's review row 17 (22 Dec): with a year picked, say plainly which parts follow it. Every figure from the
 * breakdown overview to the response and repair times reads the year; the machines down now, the three cards and the
 * breakdown-free trend are about today and do not move.
 */
function YearsNote({ years }: { years: string }) {
  const { t } = useTranslation();
  const label = years === 'all' ? t('review.today.allYears') : years;
  return <p className="v2-sub">{t('review.today.yearsNote', { years: label })}</p>;
}

/** The Dashboard (Today). A machine, a cell or a person opens as a full page, which lives in the URL. */
export function DashboardView({
  model,
  nav,
  title,
  reads = NOTHING_READ,
}: {
  model: DashboardModel;
  nav: NavItem[];
  title: string;
  reads?: TodayReads;
}) {
  return (
    <EntityShell nav={nav} title={title}>
      <Body model={model} reads={reads} />
    </EntityShell>
  );
}
