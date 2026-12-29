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
import type { MessageKey } from '@uptimo/shared/i18n';
import { readsAnalytics } from '../../../roles.js';
import { CHECKLIST_PATH } from '../../analytics/groups.js';
import {
  PLANT_GROUPS,
  PLANT_PAGES,
  type PlantGroup,
  type PlantPage,
  type PlantPageSpec,
} from './pages.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { settingsAccess } from './model.js';
import { V2_VIEWS } from './registry.js';
import { SettingsGuide } from './guide.js';
import './settings.css';

/** One page's link: its name (Jobs with its failed count), and on the phone home its sub line and a chevron. */
function PageLink({
  spec: { page: to, key },
  failed,
  page,
  phone,
}: {
  spec: PlantPageSpec;
  failed: number;
  page: PlantPage;
  phone: boolean;
}) {
  const { t } = useTranslation();
  return (
    <li>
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
  );
}

/** What this login may open beyond the plant pages: each adds a link under its heading. */
export interface MenuRights {
  /** `settings.sla`: Severity and SLA under Maintenance. */
  sla: boolean;
  /** `emergency.close`: the Emergencies log under Records and system. */
  emergencies: boolean;
  /** Reads the figures: the Data checklist (the records to fix) under Records and system. */
  checklist: boolean;
}

/**
 * Pages that live elsewhere but are listed here: Severity and SLA (`/desk/settings`, moved from the Desk by Bhaven's
 * review row 74), and Emergencies and the Data checklist, which left Park for later on 23 Dec 2026 (ADR 0320).
 */
export function linksOf(group: PlantGroup, rights: MenuRights): { to: string; key: MessageKey }[] {
  if (group === 'upkeep')
    return rights.sla ? [{ to: '/desk/settings', key: 'deskApp.severitySla' }] : [];
  if (group !== 'records') return [];
  return [
    ...(rights.emergencies
      ? [{ to: '/analytics/emergencies', key: 'ashell.tab.emergencies' as const }]
      : []),
    ...(rights.checklist
      ? [{ to: CHECKLIST_PATH, key: 'analytics.screen.data-checklist' as const }]
      : []),
  ];
}

/** The rights `linksOf` reads, from the login's role. */
const rightsOf = (role: string | undefined): MenuRights => ({
  sla: holds(role, 'settings.sla'),
  emergencies: holds(role, 'emergency.close'),
  checklist: role !== undefined && readsAnalytics(role),
});

function OutLink({ to, label }: { to: string; label: string }) {
  return (
    <li>
      <Link to={to} className="v2-link">
        {label}
      </Link>
    </li>
  );
}

/**
 * The pages under five headings (Bhaven's review row 81): Plant, Maintenance, People and access, Lists and words,
 * Records and system. A heading this login has no page under is left out. Wide and phone list the same; the phone
 * adds each page's sub line.
 */
function Menu({
  pages,
  failed,
  page,
  phone,
  rights,
}: {
  pages: readonly PlantPageSpec[];
  failed: number;
  page: PlantPage;
  phone: boolean;
  rights: MenuRights;
}) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('plant.menu')} className="v2-settings-groups">
      {PLANT_GROUPS.map((group) => {
        const mine = pages.filter((p) => p.group === group && p.inMenu !== false);
        const out = linksOf(group, rights);
        if (mine.length === 0 && out.length === 0) return null;
        return (
          <section key={group}>
            <h3>{t(`review.settings.group.${group}`)}</h3>
            <ul className="v2-stack">
              {mine.map((spec) => (
                <PageLink key={spec.page} spec={spec} failed={failed} page={page} phone={phone} />
              ))}
              {out.map((link) => (
                <OutLink key={link.to} to={link.to} label={t(link.key)} />
              ))}
            </ul>
          </section>
        );
      })}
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

/** The page's box (S84) and its view; `home` (the phone menu) has none. */
function PageBody({ page }: { page: PlantPage }) {
  if (page === 'home') return null;
  const View = V2_VIEWS[page];
  return (
    <>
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
          <Menu pages={pages} failed={failed} page={page} phone={false} rights={props.rights} />
        </div>
        <div className="v2-settings-page">
          <PageBody page={page} />
        </div>
      </div>
    );
  return (
    <>
      {phoneMenu ? (
        <Menu pages={pages} failed={failed} page={page} phone rights={props.rights} />
      ) : (
        <Link to="/settings" className="v2-link">
          {t('plant.title')}
        </Link>
      )}
      {phoneMenu ? null : <PageBody page={page} />}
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
