import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router-dom';
import { getMe } from '../../../api.js';
import { holds } from '../../../data/index.js';
import { useWide } from '../../../patterns/wide.js';
import { canSetUpCompany } from '../../settings/jobs-access.js';
import { canSeeJobs, useFailedCount } from './jobs.js';
import { readsAnalytics } from '../../../roles.js';
import { PLANT_PAGES, type PlantPage, type PlantPageSpec } from './pages.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { settingsAccess } from './model.js';
import { V2_VIEWS } from './registry.js';
import { SettingsGuide } from './guide.js';
import { EntryTabs, SettingsMenu, type MenuRights } from './menu.js';
import './settings.css';

export { linksOf, type MenuRights } from './menu.js';

/** The rights `linksOf` reads, from the login's role. */
const rightsOf = (role: string | undefined): MenuRights => ({
  sla: holds(role, 'settings.sla'),
  emergencies: holds(role, 'emergency.close'),
  checklist: role !== undefined && readsAnalytics(role),
});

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

/** The page's box (S84) and its view; `home` (the phone menu) has none. */
function PageBody({ page, pages }: { page: PlantPage; pages: readonly PlantPageSpec[] }) {
  if (page === 'home') return null;
  const View = V2_VIEWS[page];
  return (
    <>
      <EntryTabs pages={pages} page={page} />
      <SettingsGuide page={page} />
      <View />
    </>
  );
}

/**
 * What an admin or head sees. Wide: the menu in its own column beside the open page, so a click shows the page at once
 * (Bhaven's review row 82: the page used to open below the whole menu, off screen). Phone: the home list or a back
 * link, then the page. Settings is no longer part of the Desk (row 81), so there is no "Back to desk".
 */
function Allowed(props: {
  page: PlantPage;
  wide: boolean;
  pages: readonly PlantPageSpec[];
  failed: number;
  rights: MenuRights;
}) {
  const { t } = useTranslation();
  const { page, wide, pages, failed } = props;
  const phoneMenu = !wide && page === 'home';
  if (wide)
    return (
      <div className="v2-settings">
        <div className="v2-settings-menu">
          <SettingsMenu
            pages={pages}
            failed={failed}
            page={page}
            phone={false}
            rights={props.rights}
          />
        </div>
        <div className="v2-settings-page">
          <PageBody page={page} pages={pages} />
        </div>
      </div>
    );
  return (
    <>
      {phoneMenu ? (
        <SettingsMenu pages={pages} failed={failed} page={page} phone rights={props.rights} />
      ) : (
        <Link to="/settings" className="v2-link">
          {t('plant.title')}
        </Link>
      )}
      {phoneMenu ? null : <PageBody page={page} pages={pages} />}
    </>
  );
}

/** Settings (S26): the kit shell, the menu of plant pages, the admin|head gate, and the page's body. */
export function SettingsView({ page }: { page: PlantPage }) {
  const { t } = useTranslation();
  const wide = useWide();
  const user = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const access = settingsAccess(user?.role);
  const failed = useFailedCount(user);
  // Settings opens from the profile menu, not the Desk (row 81): no menu item is marked current.
  const nav = useNav('today', user?.role).map((item) => ({ ...item, current: false }));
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
          rights={rightsOf(user?.role)}
        />
      ) : null}
    </EntityShell>
  );
}
