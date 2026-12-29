/* eslint-disable i18next/no-literal-string -- column keys, ids and class names only; every visible word goes through t() */
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import type { PmAnalysisReply, PmAnalysisRow } from '@uptimo/shared/pm-analysis';
import { DataTable, type Column, type TableWords } from '../../../ui/v2/data-table.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { formatMinutes } from '../../../ui/v2/format.js';
import { machineChip } from '../figures/read.js';
import { hasPointsLeft, NOTHING, rowHref, type CategoryLine } from './model.js';

/** The two tables of PM analytics (ADR 0315): average time by machine category, then every PM with its points. */

type T = (key: string, values?: Record<string, string | number>) => string;

export function useWords(): {
  t: T;
  words: (title: string, sub: string, search: string) => TableWords;
} {
  const { t: i18n } = useTranslation();
  const t: T = (key, values) => (values ? i18n(key, values) : i18n(key));
  const words = (title: string, sub: string, search: string): TableWords => ({
    title,
    sub,
    search,
    showing: t('pman.showing'),
    noResults: t('pman.noResults'),
    open: t('pman.open'),
  });
  return { t, words };
}

/** "22 Dec 2026", the day first as the plant writes it; a plant day is read in UTC so no time zone moves it. */
export function useLongDay(): (day: string) => string {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-IN' : i18n.language, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return (day) => format.format(new Date(`${day}T00:00:00Z`));
}

/** A number with its bar against the longest row. */
function Bar({ text, value, max }: { text: string; value: number; max: number }) {
  return (
    <span className="v2-cellbar">
      <span>{text}</span>
      <span className="v2-cellbar-track" aria-hidden="true">
        <span style={{ width: `${max > 0 ? ((value / max) * 100).toFixed(1) : 0}%` }} />
      </span>
    </span>
  );
}

/** "37 of 38", and how many were left when some were: the reason to open that PM. */
function Points({ ticked, total, t }: { ticked: number; total: number; t: T }) {
  const left = total - ticked;
  return (
    <>
      {left > 0 ? (
        <span className="v2-pill v2-pill-risk">{t('pman.points.left', { n: left })}</span>
      ) : null}{' '}
      {t('pman.points', { ticked, total })}
    </>
  );
}

/** One decimal down the whole column ("99.0%" beside "98.8%"), so the figures line up; a full 100% stays whole. */
const pct = (value: number | null): string =>
  value === null ? NOTHING : value >= 100 ? '100%' : `${value.toFixed(1)}%`;

function categoryColumns(t: T, longest: number): Column<CategoryLine>[] {
  return [
    {
      key: 'category',
      label: t('pman.col.category'),
      cell: (r) => r.category ?? t('pman.cat.none'),
      sortBy: (r) => r.category ?? '',
    },
    {
      key: 'avg',
      label: t('pman.col.avg'),
      numeric: true,
      cell: (r) =>
        r.avgMinutes === null ? (
          t('pman.time.none')
        ) : (
          <Bar text={formatMinutes(r.avgMinutes)} value={r.avgMinutes} max={longest} />
        ),
      sortBy: (r) => r.avgMinutes ?? -1,
    },
    {
      key: 'pms',
      label: t('pman.col.pms'),
      numeric: true,
      cell: (r) =>
        r.timed === r.pms ? String(r.pms) : t('pman.pms.timed', { pms: r.pms, timed: r.timed }),
      sortBy: (r) => r.pms,
    },
    {
      key: 'ticked',
      label: t('pman.col.ticked'),
      numeric: true,
      cell: (r) => pct(r.tickedPct),
      sortBy: (r) => r.tickedPct ?? -1,
    },
  ];
}

export function CategoryTable({ reply }: { reply: PmAnalysisReply }) {
  const { t, words } = useWords();
  const longest = Math.max(0, ...reply.byCategory.map((r) => r.avgMinutes ?? 0));
  return (
    <DataTable
      rows={reply.byCategory}
      rowKey={(r) => r.category ?? ''}
      columns={categoryColumns(t, longest)}
      filters={[]}
      text={(r) => r.category ?? t('pman.cat.none')}
      words={words(t('pman.cat.title'), t('pman.cat.sub'), t('pman.search.cat'))}
    />
  );
}

/** Sorts a PM with no checklist after every PM that has one: there is nothing left on it to look at. */
const NO_CHECKLIST = 2;

function pmColumns(t: T, day: (d: string) => string): Column<PmAnalysisRow>[] {
  return [
    {
      key: 'machine',
      label: t('pman.col.machine'),
      cell: (r) => <EntityChip {...machineChip(r.machineCode, r.category ?? undefined)} />,
      sortBy: (r) => r.machineCode,
    },
    {
      key: 'points',
      label: t('pman.col.points'),
      numeric: true,
      cell: (r) =>
        r.points === null ? (
          t('pman.points.none')
        ) : (
          <Points ticked={r.points.ticked} total={r.points.total} t={t} />
        ),
      sortBy: (r) => (r.points === null ? NO_CHECKLIST : r.points.ticked / r.points.total),
      status: (r) => (hasPointsLeft(r) ? 'watch' : 'neutral'),
    },
    {
      key: 'time',
      label: t('pman.col.time'),
      numeric: true,
      cell: (r) => (r.minutes === null ? t('pman.time.none') : formatMinutes(r.minutes)),
      sortBy: (r) => r.minutes ?? -1,
    },
    { key: 'date', label: t('pman.col.date'), cell: (r) => day(r.date), sortBy: (r) => r.date },
    {
      key: 'pm',
      label: t('pman.col.pm'),
      cell: (r) => r.ref ?? t('pman.log'),
      sortBy: (r) => r.ref ?? '',
    },
  ];
}

export function PmTable({ reply }: { reply: PmAnalysisReply }) {
  const { t, words } = useWords();
  const day = useLongDay();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return (
    <DataTable
      rows={reply.rows}
      rowKey={(r) => r.reportId}
      columns={pmColumns(t, day)}
      filters={[
        { key: 'all', label: t('pman.chip.all') },
        { key: 'left', label: t('pman.chip.left'), test: hasPointsLeft },
        { key: 'noTime', label: t('pman.chip.noTime'), test: (r) => r.minutes === null },
      ]}
      text={(r) => `${r.machineCode} ${r.ref ?? ''} ${r.category ?? ''}`}
      words={words(t('pman.list.title'), t('pman.list.sub'), t('pman.search'))}
      initialSort={{ key: 'points', dir: 'asc' }}
      onOpen={(r) => navigate(rowHref(r), { state: { from: `${pathname}${search}` } })}
    />
  );
}
