/* eslint-disable i18next/no-literal-string -- routes, class names and data attributes only; every visible word goes through t() */
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Emergency } from '@uptimo/shared';
import { getBrand, getMe } from '../../../api.js';
import { PageActions } from '../../../ui/v2/button.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { holds } from '../../../data/index.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { ChromeContext, EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { QuestionTabs } from '../section-tabs.js';
import { useSettingsRail } from '../settings/rail.js';
import { getLog, LOG_KEY } from './api.js';
import { EmergencyChainView } from './ChainView.js';
import { DetailBody } from './DetailView.js';
import { LOG_PATH } from './Watch.js';
import {
  dayTime,
  kindWord,
  logSheet,
  outcomeWord,
  raiserName,
  responseWord,
  whereOf,
  type Words,
} from './model.js';
import './emergency.css';

function LogTable({ rows, t }: { rows: readonly Emergency[]; t: Words }) {
  const navigate = useNavigate();
  const head = ['raised', 'kind', 'where', 'by', 'response', 'closed', 'outcome'];
  return (
    <table className="v2-table v2-em-log">
      <thead>
        <tr>
          {head.map((key) => (
            <th key={key} scope="col">
              {t(`emergency.col.${key}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((e) => (
          <tr key={e.id} onClick={() => navigate(`${LOG_PATH}/${e.id}`)}>
            <td>
              <Link to={`${LOG_PATH}/${e.id}`}>{dayTime(e.raisedAt)}</Link>
            </td>
            <td data-kind={e.kind}>{kindWord(e.kind, t)}</td>
            <td>{whereOf(e, t)}</td>
            <td>{raiserName(e, t)}</td>
            <td>{responseWord(e, t)}</td>
            <td>{e.closedAt ? dayTime(e.closedAt) : ''}</td>
            <td data-open={e.status === 'open' || undefined}>{outcomeWord(e, t)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** S73 screen 4: every press in the last 90 days, the open ones named first. */
export function EmergencyLog() {
  const { t } = useTranslation();
  const tr = t as unknown as Words;
  const log = useQuery({ queryKey: LOG_KEY, queryFn: getLog, refetchInterval: 10_000 });
  if (log.isPending) return <Skeleton blocks={3} />;
  if (log.isError) return <ErrorState onRetry={() => void log.refetch()} />;
  const rows = log.data.rows;
  const open = rows.filter((e) => e.status === 'open').length;
  return (
    <div className="v2-crud">
      <PageActions context={<p className="v2-sub">{t('emergency.log.sub')}</p>}>
        <DownloadExcel file="emergencies" sheets={[logSheet(rows, tr)]} />
      </PageActions>
      {open > 0 ? <Notice tone="loss" title={t('emergency.log.open', { count: open })} /> : null}
      {rows.length === 0 ? (
        <Notice tone="plan" title={t('emergency.log.none')} />
      ) : (
        <LogTable rows={rows} t={tr} />
      )}
    </div>
  );
}

/**
 * The log and one emergency share the Today shell; the tab row marks Emergencies on both. Opened from the Settings
 * menu (`?in=settings`), the Settings menu stays in the rail's place and the Today tabs are left out (29 Dec).
 */
function Frame({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const nav = useNav('today', me?.role);
  const [params] = useSearchParams();
  const fromSettings = params.get('in') === 'settings';
  const settingsRail = useSettingsRail(nav);
  return (
    <WhoContext.Provider
      value={{
        role: me?.role,
        company: brand || t('analytics.title'),
        section: 'today',
      }}
    >
      <ChromeContext.Provider value={fromSettings ? null : <QuestionTabs pathname={LOG_PATH} />}>
        <EntityShell nav={nav} title={title} rail={fromSettings ? settingsRail : undefined}>
          {children}
        </EntityShell>
      </ChromeContext.Provider>
    </WhoContext.Provider>
  );
}

type View = 'log' | 'chain';

/** `/analytics/emergencies`: the log; the plant head and the admin also set who is alerted (`?view=chain`). */
export function EmergencyLogRoute() {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const [params, setParams] = useSearchParams();
  const setsChain = holds(role, 'emergency.settings');
  const view: View = setsChain && params.get('view') === 'chain' ? 'chain' : 'log';
  return (
    <Frame title={t('emergency.log.title')}>
      {setsChain ? (
        <Segmented
          label={t('emergency.views')}
          options={(['log', 'chain'] as const).map((key) => ({
            key,
            label: t(`emergency.view.${key}`),
          }))}
          value={view}
          onChange={(next: View) =>
            setParams(
              (now) => {
                if (next === 'chain') now.set('view', next);
                else now.delete('view');
                return now;
              },
              { replace: true },
            )
          }
        />
      ) : null}
      {view === 'chain' ? <EmergencyChainView /> : <EmergencyLog />}
    </Frame>
  );
}

/** `/analytics/emergencies/:id`: one emergency as a full page (ADR 0170). */
export function EmergencyDetailRoute() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  return (
    <Frame title={t('emergency.log.title')}>
      <DetailBody id={id} />
    </Frame>
  );
}

/** `/analytics/emergencies/:id?`: the log, or one emergency when the id is given. */
export function EmergencyRoute() {
  const { id } = useParams();
  return id ? <EmergencyDetailRoute /> : <EmergencyLogRoute />;
}
