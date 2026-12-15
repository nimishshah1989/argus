import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { SparesAnalysisReply } from '@uptimo/shared';
import { DateField } from '../../../ui/v2/date-field.js';
import { formatMinutes, rupees } from '../../../ui/v2/format.js';
import { Panel } from '../../../ui/v2/panel.js';
import { RankedBars, type RankedRow } from '../../../ui/v2/ranked-bars.js';
import { EmptyState, ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import * as api from './api.js';
import { lastNinetyDays, qty, usedTakeaway } from './model.js';
import { useWords } from './words.js';

type UsedRow = SparesAnalysisReply['byMachine'][number];

/** The number-first strip: jobs, lines, spend when the file has prices, jobs that waited. */
function Figures({ a }: { a: SparesAnalysisReply }) {
  const t = useWords();
  const figures = [
    { id: 'jobs', value: String(a.totals.jobs) },
    { id: 'lines', value: String(a.totals.lines) },
    ...(a.hasCost && a.totals.cost !== null ? [{ id: 'spend', value: rupees(a.totals.cost) }] : []),
    { id: 'waited', value: String(a.waiting.jobs), hint: formatMinutes(a.waiting.minutes) },
  ];
  return (
    <dl className="v2-facts">
      {figures.map((f) => (
        <div key={f.id}>
          <dt className="v2-sub">{t(`spares.used.fig.${f.id}`)}</dt>
          <dd className="v2-fact-value v2-num">{f.value}</dd>
          {'hint' in f && f.hint ? <span className="v2-sub">{f.hint}</span> : null}
        </div>
      ))}
    </dl>
  );
}

/** One ranked card: a bar per row, by jobs; the rows that make half the jobs are marked. */
function Ranked({ title, rows, label }: { title: string; rows: RankedRow[]; label: string }) {
  const t = useWords();
  return (
    <Panel title={title}>
      {rows.length > 0 ? (
        <RankedBars rows={rows} label={label} />
      ) : (
        <p className="v2-sub">{t('spares.used.nothing')}</p>
      )}
    </Panel>
  );
}

function Loaded({ a }: { a: SparesAnalysisReply }) {
  const t = useWords();
  const money = (cost: number | null) => (a.hasCost && cost !== null ? rupees(cost) : undefined);
  const byJobs = (r: UsedRow): RankedRow => ({
    key: r.key,
    label: r.label,
    value: r.jobs,
    valueText: t('spares.used.jobs', { count: r.jobs }),
    countText: t('spares.used.lines', { count: r.lines }),
    moneyText: money(r.cost),
    // Use is not a loss: no bar is drawn bad (colour only for meaning).
    lit: false,
  });
  if (a.totals.lines === 0 && a.waiting.jobs === 0)
    return <EmptyState text={t('spares.used.none')} />;
  return (
    <>
      <Takeaway data={usedTakeaway(a, t)} />
      <Figures a={a} />
      {!a.hasCost ? <p className="v2-crud-hint">{t('spares.used.noCost')}</p> : null}
      <Ranked
        title={t('spares.used.bySpare')}
        label={t('spares.used.bySpare')}
        rows={a.bySpare.map((r) => ({ ...byJobs(r), countText: qty(r.qty, r.unit) }))}
      />
      <Ranked
        title={t('spares.used.byMachine')}
        label={t('spares.used.byMachine')}
        rows={a.byMachine.map(byJobs)}
      />
      <Ranked
        title={t('spares.used.byProblem')}
        label={t('spares.used.byProblem')}
        rows={a.byProblem.map(byJobs)}
      />
      <Ranked
        title={t('spares.used.waitedBy')}
        label={t('spares.used.waitedBy')}
        rows={a.waiting.byMachine.map((r) => ({
          key: r.key,
          label: r.label,
          value: r.minutes,
          valueText: formatMinutes(r.minutes),
          countText: t('spares.used.jobs', { count: r.jobs }),
        }))}
      />
    </>
  );
}

/** Used: what jobs took in a period, by spare, machine and problem, and where a job waited for a spare. */
export function UsedTab({ today }: { today: string }) {
  const t = useWords();
  const [period, setPeriod] = useState(() => lastNinetyDays(today));
  const ok = period.from !== '' && period.to !== '' && period.from <= period.to;
  const analysis = useQuery({
    queryKey: api.analysisKey(period.from, period.to),
    queryFn: () => api.getAnalysis(period.from, period.to),
    enabled: ok,
  });
  return (
    <>
      <div className="v2-crud-actions">
        <DateField
          label={t('spares.used.from')}
          value={period.from}
          onChange={(from) => setPeriod({ ...period, from })}
        />
        <DateField
          label={t('spares.used.to')}
          value={period.to}
          onChange={(to) => setPeriod({ ...period, to })}
        />
      </div>
      {!ok ? (
        <p className="v2-crud-hint">{t('spares.used.badPeriod')}</p>
      ) : analysis.data ? (
        <Loaded a={analysis.data} />
      ) : analysis.isError ? (
        <ErrorState onRetry={() => void analysis.refetch()} />
      ) : (
        <Skeleton blocks={3} />
      )}
    </>
  );
}
