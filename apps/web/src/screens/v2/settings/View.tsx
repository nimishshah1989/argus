/* eslint-disable i18next/no-literal-string -- routes, ids and prop values only; every visible word goes through t() */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router-dom';
import { getMe } from '../../../api.js';
import { holds } from '../../../data/index.js';
import { useWide } from '../../../patterns/wide.js';
import { Icon } from '../../../ui/v2/icons.js';
import { canSetUpCompany } from '../../settings/jobs-access.js';
import { canSeeJobs, countLabel, useFailedCount } from './jobs.js';
import { PLANT_PAGES, type PlantPage, type PlantPageSpec } from './pages.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { settingsAccess } from './model.js';
import { V2_VIEWS } from './registry.js';
import './settings.css';

/** The wide menu's Desk group (Open, Live), then the Plant heading. */
function DeskGroup() {
  const { t } = useTranslation();
  return (
    <>
      <h3>{t('nav.desk')}</h3>
      <ul className="v2-stack">
        <li>
          <Link to="/desk" className="v2-link">
            {t('desk.tab.open')}
          </Link>
        </li>
        <li>
          <Link to="/desk/board" className="v2-link">
            {t('deskLists.tab.live')}
          </Link>
        </li>
      </ul>
      <h3>{t('plant.menu.plant')}</h3>
    </>
  );
}

/** Wide: the Desk group then every page, the open one marked. Phone home: the same pages as a list with their sub lines. */
function Menu({
  pages,
  failed,
  page,
  phone,
  sla,
}: {
  pages: readonly PlantPageSpec[];
  failed: number;
  page: PlantPage;
  phone: boolean;
  /** Severity and SLA (`/desk/settings`), moved here from the Desk (Bhaven's review row 74): who holds `settings.sla`. */
  sla: boolean;
}) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('plant.menu')}>
      {phone ? null : <DeskGroup />}
      <ul className="v2-stack">
        {pages.map(({ page: to, key }) => (
          <li key={to}>
            <Link
              to={`/settings/${to}`}
              className="v2-link"
              aria-current={to === page ? 'page' : undefined}
            >
              <span>
                {to === 'jobs' && failed > 0
                  ? t('jobs.menu.withCount', { n: countLabel(failed) })
                  : t(key)}
              </span>
              {phone ? (
                <>
                  {' '}
                  <span>{t(`${key}.sub`)}</span>
                  <Icon name="chevronRight" size={14} />
                </>
              ) : null}
            </Link>
          </li>
        ))}
        {sla ? (
          <li>
            <Link to="/desk/settings" className="v2-link">
              {t('deskApp.severitySla')}
            </Link>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}

/** Each page is listed for who holds its right (ADR 0130); Jobs also keeps its own rule (never support staff). */
const visiblePages = (user: Parameters<typeof canSeeJobs>[0]) =>
  PLANT_PAGES.filter(
    (p) =>
      holds(user?.role, p.needs) &&
      (!p.needsJobsAccess || canSeeJobs(user)) &&
      (!p.needsPeopleAccess || canSetUpCompany(user)),
  );

/** Where wide Settings opens: Machines when this login may see it, else the first page it may. */
function firstPage(user: Parameters<typeof canSeeJobs>[0]): string {
  const mine = visiblePages(user);
  return (mine.find((p) => p.page === 'machines') ?? mine[0])?.page ?? 'machines';
}

function BackToDesk() {
  const { t } = useTranslation();
  return (
    <Link to="/desk" className="v2-link">
      {t('settings.back')}
    </Link>
  );
}

/** The page's view; `home` (the phone menu) has none. */
function PageBody({ page }: { page: PlantPage }) {
  if (page === 'home') return null;
  const View = V2_VIEWS[page];
  return <View />;
}

/**
 * What an admin or head sees. Wide: the menu in its own column beside the open page, so a click shows the page at once
 * (Bhaven's review row 82: the page used to open below the whole menu, off screen). Phone: the home list or a back
 * link, then the page or "Back to desk".
 */
function Allowed(props: {
  page: PlantPage;
  wide: boolean;
  pages: readonly PlantPageSpec[];
  failed: number;
  sla: boolean;
}) {
  const { t } = useTranslation();
  const { page, wide, pages, failed } = props;
  const phoneMenu = !wide && page === 'home';
  if (wide)
    return (
      <div className="v2-settings">
        <div className="v2-settings-menu">
          <Menu pages={pages} failed={failed} page={page} phone={false} sla={props.sla} />
        </div>
        <div className="v2-settings-page">
          <PageBody page={page} />
        </div>
      </div>
    );
  return (
    <>
      {phoneMenu ? (
        <Menu pages={pages} failed={failed} page={page} phone sla={props.sla} />
      ) : (
        <Link to="/settings" className="v2-link">
          {t('plant.title')}
        </Link>
      )}
      {phoneMenu ? <BackToDesk /> : <PageBody page={page} />}
    </>
  );
}

/** Settings (S26): the kit shell with Desk marked current, the menu of plant pages, the admin|head gate, and the page's body. */
export function SettingsView({ page }: { page: PlantPage }) {
  const { t } = useTranslation();
  const wide = useWide();
  const user = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const access = settingsAccess(user?.role);
  const failed = useFailedCount(user);
  const nav = useNav('today', user?.role).map((item) => ({ ...item, current: item.id === 'desk' }));
  // The wide layout has no home list: it opens the first page this login may see.
  if (wide && page === 'home' && user)
    return <Navigate to={`/settings/${firstPage(user)}`} replace />;
  return (
    <EntityShell nav={nav} title={t('plant.title')}>
      {access === 'waiting' ? <p>{t('common.loading')}</p> : null}
      {access === 'refused' ? (
        <>
          <h2>{t('plant.noAccess')}</h2>
          <p>{t('plant.noAccess.body')}</p>
        </>
      ) : null}
      {access === 'allowed' ? (
        <Allowed
          page={page}
          wide={wide}
          pages={visiblePages(user)}
          failed={failed}
          sla={holds(user?.role, 'settings.sla')}
        />
      ) : null}
    </EntityShell>
  );
}
