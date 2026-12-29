/* eslint-disable i18next/no-literal-string -- class names, keys and routes only; every visible word goes through t() */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PageActions } from '../../../ui/v2/button.js';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import type { FlowMonth } from '@uptimo/domain/workflow';
import { getBrand, getConfig, getMe } from '../../../api.js';
import { formatDateTime } from '../../../components/format.js';
import { http } from '../../../data/index.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { formatMinutes } from '../../../ui/v2/format.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { ChromeContext, EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { QuestionTabs } from '../section-tabs.js';
import { cumulativeCut, runningShare } from '../../../ui/v2/cumulative-cut.js';
import { DayByDay } from './daily.js';
import { shiftBands, WORK_FLOW_PATH, workbook, type WorkFlowReply } from './model.js';
import { Anatomy, Attention, ByHour, Figures, NumBar, PlainTable, RaisedGroups } from './panels.js';
import { DayView, PeopleDays, type Band } from './people.js';
import { focusOn, personName, personParam } from './person.js';
import { PersonHead } from './person-head.js';
import { sortPeople, type PeopleSort } from './sort.js';
import { Workload } from './workload.js';
import './workflow.css';
import { shownRef } from '../ticket-ref.js';

const MONTH = /^2\d{3}-(0[1-9]|1[0-2])$/;
const DAY = /^2\d{3}-\d{2}-\d{2}$/;

export const workFlowUrl = (month: string | null, day: string | null): string => {
  const q = new URLSearchParams();
  if (month) q.set('month', month);
  if (day) q.set('day', day);
  const s = q.toString();
  return `/api/v1/analytics/work-flow${s ? `?${s}` : ''}`;
};

function Fixes({ flow }: { flow: FlowMonth }) {
  const { t } = useTranslation();
  if (flow.fixes.rows.length === 0) return null;
  return (
    <Panel title={t('wflow.fixes')} sub={t('wflow.fixes.sub')} flush>
      <PlainTable
        head={[t('wflow.people.person'), ...flow.fixes.categories, t('wflow.fixes.total')]}
        rows={flow.fixes.rows.map((r) => [
          r.name,
          ...r.counts.map((n) => (n > 0 ? n : '')),
          r.total,
        ])}
      />
    </Panel>
  );
}

function SlowStarts({ flow }: { flow: FlowMonth }) {
  const { t } = useTranslation();
  const rows = flow.slowStarts;
  if (rows.length === 0) return null;
  const top = cumulativeCut(
    rows,
    (s) => s.ticketId,
    (s) => s.waitedMin,
  );
  const run = runningShare(
    rows,
    (s) => s.ticketId,
    (s) => s.waitedMin,
  );
  const max = Math.max(...rows.map((s) => s.waitedMin));
  return (
    <Panel title={t('wflow.slow')} sub={t('wflow.slow.sub')} flush>
      <PlainTable
        head={[
          t('wflow.slow.ref'),
          t('wflow.slow.place'),
          t('wflow.slow.raised'),
          t('wflow.slow.waited'),
        ]}
        cut={rows.map((s) => top.has(s.ticketId))}
        rows={rows.map((s) => [
          <a key="r" href={`/desk/${s.ticketId}`}>
            {shownRef(s.ref)}
          </a>,
          s.place,
          formatDateTime(s.raisedAt),
          <NumBar
            key="w"
            text={
              s.started
                ? formatMinutes(s.waitedMin)
                : `${formatMinutes(s.waitedMin)}, ${t('wflow.slow.notYet')}`
            }
            value={s.waitedMin}
            max={max}
            share={run.get(s.ticketId)}
          />,
        ])}
      />
      <p className="v2-sub v2-cut-note">{t('wflow.cutNote')}</p>
    </Panel>
  );
}

function Pauses({ flow }: { flow: FlowMonth }) {
  const { t } = useTranslation();
  const rows = flow.pauses.reasons;
  if (rows.length === 0) return null;
  const top = cumulativeCut(
    rows,
    (r) => r.code,
    (r) => r.pauses,
  );
  const run = runningShare(
    rows,
    (r) => r.code,
    (r) => r.pauses,
  );
  const max = Math.max(...rows.map((r) => r.pauses));
  return (
    <Panel
      title={t('wflow.pauses')}
      sub={t('wflow.pauses.sub', {
        wait: formatMinutes(flow.pauses.waitMin),
        vendor: formatMinutes(flow.pauses.vendorMin),
      })}
      flush
    >
      <PlainTable
        head={[t('wflow.pauses.reason'), t('wflow.pauses.count'), t('wflow.pauses.jobs')]}
        cut={rows.map((r) => top.has(r.code))}
        rows={rows.map((r) => [
          r.label,
          <NumBar
            key="p"
            text={String(r.pauses)}
            value={r.pauses}
            max={max}
            share={run.get(r.code)}
          />,
          r.jobs,
        ])}
      />
    </Panel>
  );
}

/** `2026-12` as "Dec 2026": a month reads the way every other month picker writes it, never as a stored code. */
function monthShown(month: string): string {
  const [year, m] = month.split('-').map(Number);
  if (!year || !m) return month;
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function Toolbar({ flow, onMonth }: { flow: WorkFlowReply; onMonth: (m: string) => void }) {
  const { t } = useTranslation();
  const sheets = workbook(flow, {
    peopleSheet: t('wflow.sheet.people'),
    raisedSheet: t('wflow.sheet.raised'),
    people: [t('wflow.col.name'), t('wflow.col.minutes'), t('wflow.col.jobs')],
    raised: [
      t('wflow.col.ref'),
      t('wflow.col.place'),
      t('wflow.col.date'),
      t('wflow.col.time'),
      t('wflow.col.response'),
      t('wflow.col.busy'),
      t('wflow.col.nothing'),
      t('wflow.col.active'),
    ],
  });
  return (
    <PageActions
      context={
        <div className="v2-wf-toolbar">
          <label className="v2-select-field">
            {t('wflow.month')}
            <select
              aria-label={t('wflow.month')}
              value={flow.month}
              onChange={(e) => onMonth(e.target.value)}
            >
              {[...flow.months].reverse().map((m) => (
                <option key={m} value={m}>
                  {monthShown(m)}
                </option>
              ))}
            </select>
          </label>
          <span className="v2-sub">{t('wflow.read', { time: formatDateTime(flow.readAt) })}</span>
        </div>
      }
    >
      <DownloadExcel file={`work-flow-${flow.month}`} sheets={sheets} />
    </PageActions>
  );
}

/** The page itself: trouble now first, then the month's figures, people by day and the panels behind them. */
export function WorkFlowView({
  flow,
  bands = [],
  person,
  onMonth,
  onDay,
}: {
  flow: WorkFlowReply;
  bands?: Band[];
  /** One person's own work flow (Bhaven's review row 70): the month narrowed to them. */
  person?: string | null;
  onMonth: (month: string) => void;
  onDay: (day: string | null) => void;
}) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<PeopleSort>('name');
  const ordered = sortPeople(flow, sort);
  if (person) {
    const mine = focusOn(flow, person);
    return (
      <div className="v2-stack v2-wf">
        <PersonHead name={personName(flow, person)} month={flow.month} />
        <Toolbar flow={mine} onMonth={onMonth} />
        <PeopleDays flow={mine} open={mine.day?.date ?? null} onDay={onDay} />
        {mine.day ? <DayView day={mine.day} bands={bands} onClose={() => onDay(null)} /> : null}
        <Fixes flow={mine} />
        <Workload flow={mine} />
      </div>
    );
  }
  return (
    <div className="v2-stack v2-wf">
      <p className="v2-lede">{t('wflow.intro')}</p>
      <Toolbar flow={flow} onMonth={onMonth} />
      <Attention flow={flow} />
      <Figures flow={flow} />
      <PeopleDays
        flow={ordered}
        open={flow.day?.date ?? null}
        onDay={onDay}
        sort={sort}
        onSort={setSort}
      />
      {flow.day ? <DayView day={flow.day} bands={bands} onClose={() => onDay(null)} /> : null}
      <DayByDay flow={flow} onDay={onDay} />
      <div className="v2-wf-two">
        <Anatomy flow={flow} />
        <RaisedGroups flow={flow} />
      </div>
      <ByHour flow={flow} />
      <Fixes flow={flow} />
      <Workload flow={ordered} />
      <SlowStarts flow={flow} />
      <Pauses flow={flow} />
    </div>
  );
}

function WorkFlowBody() {
  const [params, setParams] = useSearchParams();
  const month = MONTH.test(params.get('month') ?? '') ? params.get('month') : null;
  const day = DAY.test(params.get('day') ?? '') ? params.get('day') : null;
  const person = personParam(params.get('person'));
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const read = useQuery({
    queryKey: ['work-flow', month, day],
    queryFn: () => http<WorkFlowReply>(workFlowUrl(month, day)),
    placeholderData: (previous) => previous,
  });
  if (read.isPending) return <Skeleton blocks={4} />;
  if (read.error || !read.data) return <ErrorState onRetry={() => void read.refetch()} />;
  const flow = read.data;
  const go = (m: string, d: string | null) => {
    const next = new URLSearchParams();
    next.set('month', m);
    if (d) next.set('day', d);
    if (person) next.set('person', person);
    setParams(next, { replace: true });
  };
  return (
    <WorkFlowView
      flow={flow}
      bands={shiftBands(config.data?.shifts ?? [])}
      person={person}
      onMonth={(m) => go(m, null)}
      onDay={(d) => go(flow.month, d)}
    />
  );
}

/** `/analytics/work-flow` (ADR 0110): supervisors and above; the server refuses everyone else. */
export function WorkFlowRoute() {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const nav = useNav('people', role);
  return (
    <WhoContext.Provider
      value={{ role, company: brand || t('analytics.title'), section: 'people' }}
    >
      <ChromeContext.Provider value={<QuestionTabs pathname={WORK_FLOW_PATH} />}>
        <EntityShell nav={nav} title={t('wflow.title')}>
          <WorkFlowBody />
        </EntityShell>
      </ChromeContext.Provider>
    </WhoContext.Provider>
  );
}
