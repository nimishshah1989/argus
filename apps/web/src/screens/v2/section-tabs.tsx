import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getMe } from '../../api.js';
import { Segmented } from '../../ui/v2/segmented.js';
import { place, sectionsFor, type ShellTab } from '../analytics/shell/shell-data.js';

/**
 * What sits above a page (ADR 0086): the question its menu entry answers, as one quiet line, and under it the one tab
 * row (ADR 0078 decision 1): the tabs of that entry, and only those, with the page's own tab pressed. An entry with
 * no question (Machines, Bhaven's review row 37) draws no line; its tab row is named by the entry. `pathname` and
 * `search` name the page; the tabs are the ones this login's role may open. A page the map does not place draws
 * nothing; an entry with one page draws the question and no row.
 */
export function QuestionTabs({ pathname, search = '' }: { pathname: string; search?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  // The address's own query follows the page's (a view inside a page, such as the register's `show=map`, has a tab).
  const at = useLocation().search.replace(/^\?/, '');
  const { section, tab, sub } = place(
    sectionsFor(me?.role, me?.grants),
    pathname,
    at ? `${search}&${at}` : search,
  );
  if (!tab) return null;
  const question = t(section.question ?? section.label);
  const shown = section.tabs.filter((each) => !each.hidden);
  const row = section.tabs.filter((each) => each.under === tab.to);
  return (
    <>
      {section.question ? (
        <p className="v2-sub" data-testid="page-question">
          {question}
        </p>
      ) : null}
      {shown.length < 2 || tab.hidden ? null : (
        // The tab row stays in view under the header while the page scrolls (elevate.css `.v2-page-tabs`), with the
        // second row under it when the page is an item of one (Bhaven's review row 59: the Breakdown explorer).
        <div className="v2-page-tabs">
          <div className="v2-stack v2-gap-8">
            <Segmented
              label={t('ashell.tabs', { section: question })}
              options={shown.map((each) => ({ key: each.to, label: t(each.label) }))}
              value={tab.to}
              onChange={(to) => navigate(to)}
            />
            <SubRow tab={tab} sub={sub} row={row} />
          </div>
        </div>
      )}
    </>
  );
}

/** The second row under a tab (Bhaven's review row 59): its items, the page's own pressed; nothing off an item. */
function SubRow({
  tab,
  sub,
  row,
}: {
  tab: ShellTab;
  sub: ShellTab | null;
  row: readonly ShellTab[];
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  if (!sub || row.length < 2) return null;
  return (
    <Segmented
      label={t('review.explorer.row', { tab: t(tab.label) })}
      options={row.map((each) => ({ key: each.to, label: t(each.label) }))}
      value={sub.to}
      onChange={(to) => navigate(to)}
    />
  );
}
