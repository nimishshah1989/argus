/* eslint-disable i18next/no-literal-string -- keys, tones, tab ids and icon names only; every visible word goes through t() */
import type { ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CriticalReply, Spare } from '@uptimo/shared';
import { describeFailure } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import * as api from './api.js';
import { qty } from './model.js';
import { StatePill } from './StockTab.js';
import { useWords } from './words.js';

type Candidate = CriticalReply['candidates'][number];
type Answer = (id: string, critical: boolean, key: string) => ReactNode;

/** A small table of its own card, or the card's quiet line when it has no row. */
function Card<R>(props: {
  rows: R[];
  columns: Column<R>[];
  rowKey: (r: R) => string;
  title: string;
  sub?: string;
  empty: string;
}) {
  const t = useWords();
  if (props.rows.length === 0)
    return (
      <Panel title={props.title} sub={props.sub}>
        <p className="v2-sub">{props.empty}</p>
      </Panel>
    );
  return (
    <DataTable
      rows={props.rows}
      rowKey={props.rowKey}
      columns={props.columns}
      filters={[]}
      text={() => ''}
      words={{
        title: props.title,
        sub: props.sub,
        search: props.title,
        showing: t('v2p.showing'),
        noResults: '',
      }}
    />
  );
}

function candidateColumns(
  t: ReturnType<typeof useWords>,
  answer: Answer | null,
): Column<Candidate>[] {
  const columns: Column<Candidate>[] = [
    {
      key: 'spare',
      label: t('spares.col.spare'),
      sortBy: (c) => c.spare.name,
      cell: (c) => `${c.spare.code} · ${c.spare.name}`,
    },
    {
      key: 'jobs',
      label: t('spares.col.jobs'),
      numeric: true,
      sortBy: (c) => c.jobs,
      cell: (c) => c.jobs,
    },
    {
      key: 'waits',
      label: t('spares.col.waits'),
      numeric: true,
      sortBy: (c) => c.waits,
      cell: (c) => c.waits,
    },
  ];
  if (answer)
    columns.push({
      key: 'answer',
      label: t('spares.col.answer'),
      cell: (c) => (
        <span className="v2-crud-actions">
          {answer(c.spare.id, true, 'spares.critical.yes')}
          {answer(c.spare.id, false, 'spares.critical.no')}
        </span>
      ),
    });
  return columns;
}

function listColumns(t: ReturnType<typeof useWords>, answer: Answer | null): Column<Spare>[] {
  const columns: Column<Spare>[] = [
    { key: 'code', label: t('spares.col.code'), sortBy: (s) => s.code, cell: (s) => s.code },
    { key: 'name', label: t('spares.col.spare'), sortBy: (s) => s.name, cell: (s) => s.name },
    {
      key: 'stock',
      label: t('spares.col.stockNow'),
      numeric: true,
      sortBy: (s) => s.stockNow ?? 0,
      cell: (s) => qty(s.stockNow, s.unit),
    },
    { key: 'state', label: t('spares.col.state'), cell: (s) => <StatePill spare={s} /> },
  ];
  if (answer)
    columns.push({
      key: 'remove',
      label: '',
      cell: (s) => answer(s.id, false, 'spares.critical.remove'),
    });
  return columns;
}

/** Critical list: the spares that earned a question (three jobs in ninety days, or a wait), and the list itself. */
export function CriticalTab({ canManage }: { canManage: boolean }) {
  const t = useWords();
  const client = useQueryClient();
  const reply = useQuery({ queryKey: api.CRITICAL_KEY, queryFn: api.getCritical });
  const decide = useMutation({
    mutationFn: ({ id, critical }: { id: string; critical: boolean }) =>
      api.decideCritical(id, critical),
    onSuccess: () => void client.invalidateQueries({ queryKey: api.SPARES_KEY }),
  });
  if (reply.isPending) return <Skeleton blocks={2} />;
  if (reply.isError) return <ErrorState onRetry={() => void reply.refetch()} />;
  const answer: Answer | null = canManage
    ? (id, critical, key) => (
        <Button
          key={key}
          disabled={decide.isPending}
          onClick={() => decide.mutate({ id, critical })}
        >
          {t(key)}
        </Button>
      )
    : null;
  return (
    <>
      <Card
        rows={reply.data.candidates}
        columns={candidateColumns(t, answer)}
        rowKey={(c) => c.spare.id}
        title={t('spares.critical.candidates')}
        sub={t('spares.critical.rule')}
        empty={t('spares.critical.noCandidate')}
      />
      <Card
        rows={reply.data.list}
        columns={listColumns(t, answer)}
        rowKey={(s) => s.id}
        title={t('spares.critical.list')}
        sub={t('spares.critical.listSub')}
        empty={t('spares.critical.none')}
      />
      {decide.error ? <ErrorNotice error={describeFailure(decide.error)} /> : null}
    </>
  );
}
