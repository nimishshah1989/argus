/* eslint-disable i18next/no-literal-string -- keys, tones, tab ids and icon names only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SpareQueueReply } from '@uptimo/shared';
import { describeFailure } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import * as api from './api.js';
import { useWords } from './words.js';

type Name = SpareQueueReply['names'][number];

/** "Another spare": a search of the list, each spare found a button that says "It is …". */
function OtherSpare({
  selfId,
  choice,
}: {
  selfId: string;
  choice: (id: string, label: string) => ReactNode;
}) {
  const t = useWords();
  const [q, setQ] = useState('');
  const found = useQuery({
    queryKey: api.listKey(`pick:${q}`),
    queryFn: () => api.pickSpares(q),
    enabled: q.trim().length >= 2,
  });
  const others = (found.data?.spares ?? []).filter((s) => !s.pending && s.id !== selfId);
  return (
    <>
      <label className="v2-crud-field">
        {t('spares.names.another')}
        <input
          type="search"
          placeholder={t('spares.names.searchHint')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {others.length > 0 ? (
        <div className="v2-crud-actions">
          {others.slice(0, 6).map((s) => choice(s.id, `${s.code} · ${s.name}`))}
        </div>
      ) : null}
    </>
  );
}

/** One waiting name: the closest spares as buttons, a search of the rest, or a code to accept it as a new spare. */
function NameCard({ name }: { name: Name }) {
  const t = useWords();
  const client = useQueryClient();
  const [code, setCode] = useState('');
  const done = { onSuccess: () => void client.invalidateQueries({ queryKey: api.SPARES_KEY }) };
  const merge = useMutation({
    mutationFn: (into: string) => api.mergeName(name.spare.id, into),
    ...done,
  });
  const accept = useMutation({
    mutationFn: () => api.acceptName(name.spare.id, code.trim()),
    ...done,
  });
  const busy = merge.isPending || accept.isPending;
  const choice = (id: string, label: string) => (
    <Button key={id} disabled={busy} onClick={() => merge.mutate(id)}>
      {t('spares.names.itIs', { spare: label })}
    </Button>
  );
  const failed = merge.error ?? accept.error;
  return (
    <Panel
      title={name.spare.name}
      sub={t('spares.names.on', { lines: name.lines, reports: name.reports })}
    >
      {name.suggestions.length > 0 ? (
        <div className="v2-crud-actions">
          {name.suggestions.map((s) => choice(s.id, `${s.code} · ${s.name}`))}
        </div>
      ) : (
        <p className="v2-sub">{t('spares.names.noMatch')}</p>
      )}
      <OtherSpare selfId={name.spare.id} choice={choice} />
      <div className="v2-crud-actions">
        <label className="v2-crud-field">
          {t('spares.names.code')}
          <input maxLength={60} value={code} onChange={(e) => setCode(e.target.value)} />
        </label>
        <Button disabled={busy || code.trim() === ''} onClick={() => accept.mutate()}>
          {t('spares.names.accept')}
        </Button>
      </div>
      {failed ? <ErrorNotice error={describeFailure(failed)} /> : null}
    </Panel>
  );
}

/** Names to match: what technicians typed and the old reports' spellings, each waiting for a person to say what it is. */
export function NamesTab() {
  const t = useWords();
  const client = useQueryClient();
  const queue = useQuery({ queryKey: api.QUEUE_KEY, queryFn: api.getQueue });
  const collect = useMutation({
    mutationFn: api.collectNames,
    onSuccess: () => void client.invalidateQueries({ queryKey: api.SPARES_KEY }),
  });
  if (queue.isPending) return <Skeleton blocks={2} />;
  if (queue.isError) return <ErrorState onRetry={() => void queue.refetch()} />;
  const { names } = queue.data;
  return (
    <>
      <Takeaway
        data={
          names.length > 0
            ? {
                tone: 'risk',
                tag: t('spares.tag.toMatch'),
                text: t('spares.names.waiting', { n: names.length }),
              }
            : { tone: 'gain', tag: t('spares.tag.ok'), text: t('spares.names.none') }
        }
      />
      <div className="v2-crud-actions">
        <Button disabled={collect.isPending} onClick={() => collect.mutate()}>
          {t('spares.names.collect')}
        </Button>
      </div>
      {collect.error ? <ErrorNotice error={describeFailure(collect.error)} /> : null}
      {names.map((name) => (
        <NameCard key={name.spare.id} name={name} />
      ))}
    </>
  );
}
