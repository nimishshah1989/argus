/* eslint-disable i18next/no-literal-string -- routes and icon names only; every visible word goes through t() */
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getBrand, getMe } from '../../../api.js';
import { LinkButton } from '../../../ui/v2/button.js';
import { DraftsList } from '../../../ui/v2/drafts-list.js';
import type { DrawerSpec } from '../../../ui/v2/drawer.js';
import { EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { OfflineNotice, SyncStatus } from './parts.js';
import { DeskTabBar, type DeskTab } from './tab-bar.js';
import { TicketChatsProvider } from './chat-tab.js';

/** The rail of a desk page: the login's sections, with the desk (its foot entry) marked as the page you are on. */
export function useDeskNav(role: string | undefined) {
  return useNav('today', role).map((item) => ({ ...item, current: item.id === 'desk' }));
}

/**
 * The desk's head row (Bhaven's review rows 73, 74): "Updated · sync" with Report a problem at its right (Live board
 * beside it on Team; ADR 0450), then the phone app's tabs. The person's own settings (password, language, sign out) are
 * the header's profile menu (row 21); plant settings live in the main app.
 */
function DeskHead({
  current,
  updated,
  actions,
}: {
  current: DeskTab;
  updated?: string;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div className="v2-desk-head">
        <p className="v2-sub v2-desk-sync">
          {updated ? <span>{updated}</span> : null}
          <SyncStatus />
        </p>
        <div className="v2-desk-head-actions">
          {actions}
          <LinkButton href="/floor" tier="secondary" icon="alert" small>
            {t('deskLists.reportProblem')}
          </LinkButton>
          {current === 'team' ? (
            <LinkButton href="/desk/board" tier="secondary" icon="cell" small>
              {t('board.title')}
            </LinkButton>
          ) : null}
        </div>
      </div>
      <DeskTabBar current={current} />
    </>
  );
}

/** The frame's company name and role, as the analytics screens give it (the header's plant, the search's pages). */
export function DeskWho({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  return (
    <WhoContext.Provider value={{ role, company: brand || t('analytics.title') }}>
      {children}
    </WhoContext.Provider>
  );
}

/**
 * A desk page in the v2 Shell (ADR 0055 point 2, S28): the rail with Desk current, the title in the header, the
 * section tabs and tools, "Updated · sync", the offline notice, the drafts, then the page. `drawer` is the ticket
 * opened beside the list on a wide screen.
 */
export function DeskFrame({
  title,
  updated,
  current,
  drawer = null,
  actions,
  children,
}: {
  title: string;
  updated?: string;
  current: DeskTab;
  drawer?: DrawerSpec | null;
  /** The page's own key action (New task, New request), first in the head row's one action place (ADR 0450). */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const nav = useDeskNav(role);
  return (
    <DeskWho>
      <EntityShell nav={nav} title={title} drawer={drawer}>
        <div className="v2-desk v2-desk-app">
          <DeskHead current={current} updated={updated} actions={actions} />
          <OfflineNotice />
          <DraftsList />
          <TicketChatsProvider>{children}</TicketChatsProvider>
        </div>
      </EntityShell>
    </DeskWho>
  );
}

/** A login whose role may not open this screen (B4): say so, and offer what it can do. */
export function NotAvailable({ roleLabel }: { roleLabel: string }) {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const nav = useDeskNav(role);
  return (
    <DeskWho>
      <EntityShell nav={nav} title={t('desk.title')}>
        <section className="v2-card v2-pad v2-stack v2-desk-refused">
          <span className="v2-pill v2-pill-neutral">{roleLabel}</span>
          <h2 className="v2-h2">{t('deskLists.notAvailable')}</h2>
          <p className="v2-sub">{t('deskLists.notAvailable.body')}</p>
          <Link to="/floor" className="v2-btn v2-btn-primary">
            {t('deskLists.reportProblem')}
          </Link>
        </section>
      </EntityShell>
    </DeskWho>
  );
}
