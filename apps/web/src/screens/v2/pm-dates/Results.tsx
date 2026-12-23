/* eslint-disable i18next/no-literal-string -- class names, keys and ids only; every visible word goes through t() */
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { TicketLink } from './TicketLink.js';
import type { PmFiguresReply } from '@uptimo/shared';
import { ApiError } from '../../../data/index.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { FigureTile } from '../../../ui/v2/figure-tile.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import type { Translate } from '../figures/read.js';
import { figuresKey, getPmFigures } from './api.js';
import {
  followedRows,
  RESULTS,
  RESULTS_ANCHOR,
  resultCounts,
  resultOf,
  resultsPeriod,
  resultTiles,
  type Result,
} from './results-model.js';
import { StagePill } from './Table.js';
import { scrollBelowBars } from './scroll.js';
import { bareCell } from '../cell-name.js';

/** "22 Dec 2026": a result can be a year old, so the year shows. A plant day, read in UTC. */
function useLongDay() {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return (day: string) => format.format(new Date(`${day}T00:00:00Z`));
}

function Machine({
  row,
}: {
  row: { machineId: string; machineCode: string; cell: string | null };
}) {
  const { t } = useTranslation();
  return (
    <span className="v2-pmd-stack">
      <EntityChip kind="machine" id={row.machineId} label={row.machineCode} />
      {row.cell ? (
        <span className="v2-sub">{t('pmdates.inCell', { cell: bareCell(row.cell) })}</span>
      ) : null}
    </span>
  );
}

/** A result list in the page's table look; the machine is each row's header. */
function ResultTable({ heads, children }: { heads: string[]; children: React.ReactNode }) {
  return (
    <div className="v2-card v2-flush">
      <div className="v2-table-scroll">
        <table className="v2-table v2-pmd-table">
          <thead>
            <tr>
              {heads.map((head) => (
                <th key={head} scope="col">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}

function OverdueList({
  reply,
  canOpen,
  downOf,
  onOpen,
}: {
  reply: PmFiguresReply;
  canOpen: (id: string) => boolean;
  /** The open breakdown holding a date up, from the date list ("Machine down", as on the calendar). */
  downOf?: (id: string) => { ref: string } | undefined;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const day = useLongDay();
  if (reply.overdue.length === 0)
    return <p className="v2-no-results">{t('pmdates.res.empty.overdue')}</p>;
  const heads = ['col.machine', 'res.col.planned', 'res.col.late', 'col.stage', 'open'];
  return (
    <ResultTable heads={heads.map((key) => t(`pmdates.${key}`))}>
      {reply.overdue.map((row) => (
        <tr key={row.id}>
          <th scope="row">
            <Machine row={row} />
          </th>
          <td>{day(row.plannedOn)}</td>
          <td>
            <span className="v2-pmd-stack">
              <span>{t('pmdates.res.days', { n: row.daysOverdue })}</span>
              {row.pastTolerance ? (
                <span className="v2-sub v2-pmd-late">{t('pmdates.res.pastWindow')}</span>
              ) : (
                <span className="v2-sub">
                  {t('pmdates.res.inWindow', { n: row.toleranceDays })}
                </span>
              )}
            </span>
          </td>
          <td>
            <StagePill stage={row.stage} down={downOf?.(row.id)} />
          </td>
          <td>
            {canOpen(row.id) ? (
              <button type="button" className="v2-row-action" onClick={() => onOpen(row.id)}>
                {t('pmdates.open')}
              </button>
            ) : null}
          </td>
        </tr>
      ))}
    </ResultTable>
  );
}

function MissedList({ reply }: { reply: PmFiguresReply }) {
  const { t } = useTranslation();
  const day = useLongDay();
  if (reply.missed.length === 0)
    return <p className="v2-no-results">{t('pmdates.res.empty.missed')}</p>;
  const heads = [
    t('pmdates.col.machine'),
    t('pmdates.res.col.planned'),
    t('pmdates.res.col.window'),
  ];
  return (
    <ResultTable heads={heads}>
      {reply.missed.map((row) => (
        <tr key={row.id}>
          <th scope="row">
            <Machine row={row} />
          </th>
          <td>{day(row.plannedOn)}</td>
          <td>{t('pmdates.res.window', { n: row.toleranceDays })}</td>
        </tr>
      ))}
    </ResultTable>
  );
}

function AfterList({ reply }: { reply: PmFiguresReply }) {
  const { t } = useTranslation();
  const day = useLongDay();
  const rows = followedRows(reply);
  if (rows.length === 0) return <p className="v2-no-results">{t('pmdates.res.empty.after')}</p>;
  const heads = [
    t('pmdates.col.machine'),
    t('pmdates.res.col.doneOn'),
    t('pmdates.res.col.breakdowns'),
  ];
  return (
    <ResultTable heads={heads}>
      {rows.map((row) => (
        <tr key={row.occurrenceId}>
          <th scope="row">
            <Machine row={row} />
          </th>
          <td>
            <span className="v2-pmd-stack">
              <span>{day(row.doneOn)}</span>
              {row.windowOver ? null : <span className="v2-sub">{t('pmdates.res.running')}</span>}
            </span>
          </td>
          <td>
            <span className="v2-pmd-pills">
              {row.breakdowns.map((bd) => (
                <span key={bd.ticketId} className="v2-pmd-stack">
                  <TicketLink id={bd.ticketId}>{bd.ref}</TicketLink>
                  <span className="v2-sub">{t('pmdates.res.daysAfter', { n: bd.days })}</span>
                </span>
              ))}
            </span>
          </td>
        </tr>
      ))}
    </ResultTable>
  );
}

/** The figures, then the list behind the chosen one. */
export function ResultsBody({
  reply,
  canOpen,
  downOf,
  onOpen,
}: {
  reply: PmFiguresReply;
  canOpen: (id: string) => boolean;
  /** The open breakdown holding a date up, from the date list ("Machine down", as on the calendar). */
  downOf?: (id: string) => { ref: string } | undefined;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const counts = resultCounts(reply);
  const result = resultOf(params.get('result'), counts);
  const choose = (next: Result) =>
    setParams(
      (now) => {
        now.set('result', next);
        return now;
      },
      { replace: true },
    );
  return (
    <>
      <div className="v2-tile-set">
        {resultTiles(reply, t as unknown as Translate).map((figure) => (
          <FigureTile key={figure.id} figure={figure} />
        ))}
      </div>
      <Segmented
        label={t('pmdates.res.lists')}
        options={RESULTS.map((key) => ({
          key,
          label: t('pmdates.view', { name: t(`pmdates.res.list.${key}.name`), n: counts[key] }),
        }))}
        value={result}
        onChange={choose}
      />
      <p className="v2-sub">
        {t(`pmdates.res.list.${result}.sub`, { days: reply.breakdownsAfter.windowDays })}
      </p>
      {result === 'overdue' ? (
        <OverdueList reply={reply} canOpen={canOpen} downOf={downOf} onOpen={onOpen} />
      ) : null}
      {result === 'missed' ? <MissedList reply={reply} /> : null}
      {result === 'after' ? <AfterList reply={reply} /> : null}
    </>
  );
}

/**
 * How PM went over the last twelve months (ADR 0098 on screen). Only maintenance planners and those who answer for
 * production may read it; anyone else gets a refusal and the section stays away.
 */
export function PmResults({
  today,
  canOpen,
  downOf,
  onOpen,
}: {
  today: string;
  canOpen: (id: string) => boolean;
  /** The open breakdown holding a date up, from the date list ("Machine down", as on the calendar). */
  downOf?: (id: string) => { ref: string } | undefined;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const day = useLongDay();
  const period = resultsPeriod(today);
  const figures = useQuery({
    queryKey: figuresKey(period),
    queryFn: () => getPmFigures(period),
    refetchInterval: 300_000,
  });
  const ref = useRef<HTMLElement>(null);
  const [params] = useSearchParams();
  const asked = params.get('result');
  const ready = Boolean(figures.data);
  // A tile links here with `?result=`: bring the list into view once it is drawn.
  useEffect(() => {
    if (asked && ready) scrollBelowBars(ref.current);
  }, [asked, ready]);
  if (figures.error instanceof ApiError && figures.error.status === 403) return null;
  let body = <Skeleton blocks={2} />;
  if (figures.isError) body = <ErrorState onRetry={() => void figures.refetch()} />;
  else if (figures.data)
    body = <ResultsBody reply={figures.data} canOpen={canOpen} downOf={downOf} onOpen={onOpen} />;
  return (
    <section
      ref={ref}
      id={RESULTS_ANCHOR}
      className="v2-pmd-head"
      aria-labelledby="pm-results-title"
    >
      <h2 id="pm-results-title" className="v2-h2">
        {t('pmdates.res.title')}
      </h2>
      <p className="v2-sub">
        {t('pmdates.res.lead', { from: day(period.from), to: day(period.to) })}
      </p>
      {body}
    </section>
  );
}
