/* eslint-disable i18next/no-literal-string -- keys, tones, tab ids and icon names only; every visible word goes through t() */
import { useQuery } from '@tanstack/react-query';
import type { SpareListReply } from '@uptimo/shared';
import { useLocation, useNavigate } from 'react-router-dom';
import { canManageSpares, canSeeSpares, type Role } from '@uptimo/domain';
import { getBrand, getMe } from '../../../api.js';
import { RefusedState, ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { TileSet } from '../../../ui/v2/tile-set.js';
import { EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import * as api from './api.js';
import { CriticalTab } from './CriticalTab.js';
import { FilesTab } from './FilesTab.js';
import { readerDay, sparesTiles, tabOf, TABS, type Tab } from './model.js';
import { NamesTab } from './NamesTab.js';
import { StockTab } from './StockTab.js';
import { UsedTab } from './UsedTab.js';
import { useWords } from './words.js';
import './spares.css';

/** The open tab's body; Names to match and SAP files are for those who run the spares (`spares.manage`). */
function TabBody({
  tab,
  manage,
  list,
  go,
}: {
  tab: Tab;
  manage: boolean;
  list: SpareListReply;
  go: (tab: Tab) => void;
}) {
  if (tab === 'names' && manage) return <NamesTab />;
  if (tab === 'used') return <UsedTab today={readerDay()} />;
  if (tab === 'critical') return <CriticalTab canManage={manage} />;
  if (tab === 'files' && manage) return <FilesTab stockAsOf={list.stockAsOf} />;
  return <StockTab list={list} canManage={manage} onFiles={() => go('files')} />;
}

/** The figures behind the tiles and the Names tab's count: the queue and the stores file only for `spares.manage`. */
function useCounts(manage: boolean) {
  const list = useQuery({ queryKey: api.listKey(), queryFn: () => api.getSpares() });
  const queue = useQuery({ queryKey: api.QUEUE_KEY, queryFn: api.getQueue, enabled: manage });
  const consumption = useQuery({
    queryKey: api.CONSUMPTION_KEY,
    queryFn: api.getConsumption,
    enabled: manage,
  });
  const pending = list.data?.counts.pending ?? 0;
  const names = manage ? (queue.data?.names.length ?? pending) : pending;
  const waiting = manage ? (consumption.data?.waiting ?? null) : null;
  return { list, names, waiting };
}

/** S72 Spares (ADR 0090): tiles first, then the tab that answers "do we have the part?" and its neighbours. */
export function SparesView({ manage }: { manage: boolean }) {
  const t = useWords();
  const navigate = useNavigate();
  const tab = tabOf(useLocation().search);
  const go = (next: Tab) => navigate(`/spares?tab=${next}`);
  const { list, names, waiting } = useCounts(manage);
  if (list.isPending) return <Skeleton blocks={3} />;
  if (list.isError) return <ErrorState onRetry={() => void list.refetch()} />;
  const tabs = TABS.filter((each) => manage || (each !== 'names' && each !== 'files'));
  const label = (each: Tab) =>
    each === 'names' && names > 0
      ? t('spares.tab.namesCount', { n: names })
      : t(`spares.tab.${each}`);
  const empty = list.data.spares.length === 0 && list.data.stockAsOf === null;
  return (
    <div className="v2-spares">
      <p className="v2-crud-hint">{t('spares.question')}</p>
      {empty ? null : <TileSet items={sparesTiles({ list: list.data, names, waiting }, t)} />}
      <Segmented
        label={t('spares.title')}
        options={tabs.map((each) => ({ key: each, label: label(each) }))}
        value={tabs.includes(tab) ? tab : 'stock'}
        onChange={go}
      />
      <TabBody tab={tab} manage={manage} list={list.data} go={go} />
    </div>
  );
}

/** `/spares`: the page in the v2 shell. A login without the spares right sees the refusal, not an empty list. */
export function SparesRoute() {
  const t = useWords();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const nav = useNav('spares', me?.role);
  const who = me ? { role: me.role as Role, grants: me.grants } : null;
  return (
    <WhoContext.Provider
      value={{ role: me?.role, company: brand || t('analytics.title'), section: undefined }}
    >
      <EntityShell nav={nav} title={t('spares.title')}>
        {!who ? (
          <Skeleton blocks={3} />
        ) : canSeeSpares(who) ? (
          <SparesView manage={canManageSpares(who)} />
        ) : (
          <RefusedState />
        )}
      </EntityShell>
    </WhoContext.Provider>
  );
}
