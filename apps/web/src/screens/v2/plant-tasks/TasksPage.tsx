/* eslint-disable i18next/no-literal-string -- ids, routes, tones and icon names only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { PlantTaskItem } from '@uptimo/shared';
import { getConfig, getMe, getState, type Config } from '../../../api.js';
import { holds } from '../../../data/index.js';
import { LinkButton, PageActions } from '../../../ui/v2/button.js';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { DeskFrame } from '../desk/Frame.js';
import { listTasks, TASKS_KEY } from './api.js';
import { categoryLabel, rangeFor, statusWords, tasksSheet, type RangeKey } from './model.js';
import { NEW_TASK_PATH } from './paths.js';
import { plantToday } from '../desk/model.js';
import { RepeatMark, TaskStatus } from './parts.js';
import { formatShortDate } from './words.js';
import './plant-tasks.css';

type T = ReturnType<typeof useTranslation>['t'];

function columns(config: Config | undefined, t: T, lang: string): Column<PlantTaskItem>[] {
  return [
    {
      key: 'day',
      label: t('ptask.col.day'),
      sortBy: (r) => r.day,
      cell: (r) => formatShortDate(r.day, lang),
      group: (r) => r.day,
    },
    {
      key: 'task',
      label: t('ptask.col.task'),
      sortBy: (r) => r.title,
      cell: (r) => (
        <span className="v2-ptask-name">
          <span>{r.title}</span>
          <span className="v2-sub v2-ptask-where">
            {[r.ref, r.location].filter(Boolean).join(' · ')}
            {r.repeats ? <RepeatMark /> : null}
          </span>
        </span>
      ),
    },
    {
      key: 'category',
      label: t('ptask.col.category'),
      sortBy: (r) => categoryLabel(config, r.category),
      cell: (r) => categoryLabel(config, r.category),
      look: 'category',
    },
    {
      key: 'assignee',
      label: t('ptask.col.assignee'),
      sortBy: (r) => r.assigneeName ?? '',
      cell: (r) => r.assigneeName ?? '',
    },
    {
      key: 'status',
      label: t('ptask.col.status'),
      sortBy: (r) => statusWords(r, t),
      cell: (r) => <TaskStatus item={r} />,
    },
    {
      key: 'checks',
      label: t('ptask.col.checks'),
      cell: (r) =>
        r.checksTotal > 0 ? t('ptask.checks', { done: r.checksDone, total: r.checksTotal }) : '',
    },
    {
      key: 'doneBy',
      label: t('ptask.col.doneBy'),
      sortBy: (r) => r.closedByName ?? '',
      cell: (r) => r.closedByName ?? '',
    },
  ];
}

/**
 * A column no row fills says nothing (1 Jan polish: a plant with no categories saw an empty Category column, and a
 * week with nothing done an empty Done by): it is left out until a row has a value for it.
 */
const FILLED: Partial<Record<string, (r: PlantTaskItem) => boolean>> = {
  category: (r) => Boolean(r.category),
  checks: (r) => r.checksTotal > 0,
  doneBy: (r) => Boolean(r.closedByName),
};
const shown = (cols: Column<PlantTaskItem>[], items: PlantTaskItem[]) =>
  cols.filter((c) => {
    const filled = FILLED[c.key];
    return !filled || items.some(filled);
  });

function Table({ items, config }: { items: PlantTaskItem[]; config: Config | undefined }) {
  const { t, i18n } = useTranslation();
  return (
    <DataTable
      rows={items}
      rowKey={(r) => r.ticketId ?? `${r.seriesId}:${r.day}`}
      rowLabel={(r) => r.title}
      columns={shown(columns(config, t, i18n.language), items)}
      filters={[]}
      selects={[
        ...(items.some((r) => r.category)
          ? [
              {
                key: 'category',
                label: t('ptask.col.category'),
                all: t('ptask.chip.all'),
                value: (r: PlantTaskItem) => categoryLabel(config, r.category),
              },
            ]
          : []),
        {
          key: 'assignee',
          label: t('ptask.col.assignee'),
          all: t('ptask.chip.all'),
          value: (r) => r.assigneeName ?? '',
        },
        {
          key: 'status',
          label: t('ptask.col.status'),
          all: t('ptask.chip.all'),
          value: (r) => t(`ptask.status.${r.status}`),
        },
      ]}
      text={(r) => [r.title, r.ref, r.location, r.assigneeName].filter(Boolean).join(' ')}
      words={{
        title: t('ptask.page.title'),
        search: t('ptask.page.title'),
        showing: t('v2p.showing'),
        noResults: t('ptask.empty'),
        empty: t('ptask.empty'),
        open: t('ptask.today.open'),
      }}
      headed
      action={(r) =>
        r.ticketId ? (
          <LinkButton href={`/desk/${r.ticketId}`} tier="secondary" small>
            {t('ptask.today.open')}
          </LinkButton>
        ) : null
      }
    />
  );
}

/**
 * `/desk/tasks` (ADR 0450), the Work card's "See all": every plant task of the chosen days, raised or to come, late
 * ones first in their day, with Download Excel as the audit record. New task sits beside it for a planner.
 */
export function TasksPage(): ReactNode {
  const { t } = useTranslation();
  const [range, setRange] = useState<RangeKey>('week');
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const state = useQuery({ queryKey: ['state'], queryFn: getState });
  const today = plantToday(
    config.data?.timeZone ?? 'UTC',
    state.data ? new Date(state.data.now) : new Date(),
  );
  const { from, to } = rangeFor(range, today);
  const tasks = useQuery({
    queryKey: [...TASKS_KEY, from, to],
    queryFn: () => listTasks(from, to),
  });
  const items = tasks.data?.items ?? [];
  let body: ReactNode;
  if (tasks.data) body = <Table items={items} config={config.data} />;
  else if (tasks.error) body = <ErrorState onRetry={() => void tasks.refetch()} />;
  else body = <Skeleton blocks={3} />;
  return (
    <DeskFrame title={t('ptask.page.title')} current="open">
      <p className="v2-sub">{t('ptask.page.sub')}</p>
      <PageActions
        context={
          <Segmented
            label={t('ptask.range.label')}
            options={[
              { key: 'week', label: t('ptask.range.week') },
              { key: 'next', label: t('ptask.range.next') },
              { key: 'past', label: t('ptask.range.past') },
            ]}
            value={range}
            onChange={setRange}
          />
        }
      >
        {holds(me.data?.user.role, 'tickets.assign') ? (
          <LinkButton href={NEW_TASK_PATH} tier="primary" small>
            {t('ptask.new')}
          </LinkButton>
        ) : null}
        <DownloadExcel
          file={`plant-tasks-${from}-${to}`}
          sheets={() => tasksSheet(items, config.data, t)}
        />
      </PageActions>
      {body}
    </DeskFrame>
  );
}
