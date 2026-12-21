/* eslint-disable i18next/no-literal-string -- catalogue keys, panel names and the address's own key; every visible word goes through t() */
import { parkedUnder } from '../../analytics/shell/shell-data.js';
import { useRef, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { analyticsFiguresForQuery } from '../../../analytics-figures.js';
import {
  createDashboard,
  deleteDashboard,
  resetDashboard,
  resetRoleDashboard,
  saveDashboard,
  saveRoleDashboard,
} from '../../../api-dashboards.js';
import { getMe } from '../../../api.js';
import { readsAnalytics } from '../../../roles.js';
import { DASHBOARDS_PATH } from '../../analytics/groups.js';
import { ScreenStates } from '../../../ui/v2/screen-states.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { useScreenModel } from '../data.js';
import { ChromeContext, EntityShell, WhoContext } from '../entity/EntityShell.js';
import { DestinationScope } from '../live-frame.js';
import { useNav } from '../nav.js';
import { QuestionTabs } from '../section-tabs.js';
import { useKept } from '../kept.js';
import { useRefreshOnFigures } from '../refresh.js';
import { dashboardToShow, everyDashboard, type DashboardsModel } from './model.js';
import type { DashboardActions } from './use-board.js';
import { DashboardsView } from './View.js';

const WRITES = {
  create: createDashboard,
  save: saveDashboard,
  remove: deleteDashboard,
  reset: resetDashboard,
  saveRole: saveRoleDashboard,
  resetRole: resetRoleDashboard,
};

/** The years any card on screen asks for on its own, beside the page's. */
function ownYears(model: DashboardsModel | undefined): string[] {
  const asked = (model ? everyDashboard(model.reply) : [])
    .flatMap((dashboard) => dashboard.items)
    .flatMap((item) => (typeof item.scope.years === 'string' ? [item.scope.years] : []));
  return [...new Set(asked)].sort();
}

/**
 * The engine's reply for each of those years, read through the shared figures cache. A year no saved card asks for
 * (a card's settings trying another span) is read when first asked, not up front: each span is a whole engine run,
 * and reading every year on every visit made the first visit after a deploy wait behind them all (load test, 21 Dec).
 */
function useFiguresFor(model: DashboardsModel | undefined) {
  const [more, setMore] = useState<readonly string[]>([]);
  const asking = useRef(new Set<string>());
  const years = [...new Set([...ownYears(model), ...more])].sort();
  const replies = useQueries({
    queries: years.map((each) => ({
      ...analyticsFiguresForQuery(each),
      enabled: model?.figures !== undefined,
    })),
  });
  return (asked: string | null): FiguresReply | undefined => {
    if (asked === null) return model?.figures;
    const at = years.indexOf(asked);
    if (at >= 0) return replies[at]?.data;
    if (!asking.current.has(asked)) {
      asking.current.add(asked);
      // Asked during a render: the read is added after it.
      queueMicrotask(() => setMore((now) => [...now, asked]));
    }
    return undefined;
  };
}

/** The page under its frame's rail: the dashboards, the one the address names (`?d=`), and the writes. */
function Dashboards({ nav }: { nav: NavItem[] }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const loaded = useScreenModel('dashboards', {});
  useRefreshOnFigures(loaded.retry);
  const model = useKept(loaded);
  const figuresFor = useFiguresFor(model);
  const select = (key: string) => {
    const next = new URLSearchParams(params);
    next.set('d', key);
    setParams(next, { replace: true });
  };
  const actions: DashboardActions = {
    ...WRITES,
    select,
    // After every write the dashboards are read again, so what is on screen is always what the server holds.
    reload: (show) => {
      if (show !== undefined) select(show);
      void client.invalidateQueries({ queryKey: ['dashboards'] }).then(loaded.retry);
    },
  };
  if (model)
    return (
      <DashboardsView
        nav={nav}
        model={model}
        shown={dashboardToShow(model.reply, params.get('d'))}
        figuresFor={figuresFor}
        actions={actions}
      />
    );
  return (
    <EntityShell nav={nav} title={t('dsh.title')}>
      <ScreenStates loaded={loaded}>{() => null}</ScreenStates>
    </EntityShell>
  );
}

/**
 * "My dashboard" at `/analytics/today/dashboards`, a tab of "What needs me now" (ADR 0122). A login that reads no
 * figures (technician, the wall screen) gets the same page with its live-board cards and no tab row.
 */
export function DashboardsPage() {
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const nav = useNav(parkedUnder(role), role);
  return (
    <DestinationScope screen="dashboards">
      <WhoContext.Provider value={{ role, section: parkedUnder(role), recordsToFix: null }}>
        <ChromeContext.Provider
          value={
            role !== undefined && readsAnalytics(role) ? (
              <QuestionTabs pathname={DASHBOARDS_PATH} />
            ) : null
          }
        >
          <Dashboards nav={nav} />
        </ChromeContext.Provider>
      </WhoContext.Provider>
    </DestinationScope>
  );
}
