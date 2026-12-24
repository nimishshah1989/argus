import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { INBOX_STATUSES, type InboxItem } from '@uptimo/shared/issues-first';
import { fill } from '../../../i18n/fill.js';
import { DecisionRow } from '../../../ui/v2/domain/decision-row.js';
import { EngineTable } from '../../../ui/v2/domain/engine-table.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { inboxOf, rowOf, statusCounts } from './inbox.js';
import type { NeedsModel } from './model.js';

type Status = InboxItem['status'];

/** The desk's tickets past their clock: the table, or its plain line. Parked for later since Bhaven's review row 15. */
export function Tickets({ needs, headed = true }: { needs: NeedsModel; headed?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  if (needs.state === 'unavailable') return <p role="status">{needs.text}</p>;
  if (!needs.table)
    return (
      <p>
        {needs.empty} <span className="v2-sub">{needs.counts}</span>
      </p>
    );
  const title = t('v2d.inbox.tickets');
  return (
    <div className="v2-stack v2-gap-8 v2-past-clock">
      {headed ? <h3 className="v2-h3">{title}</h3> : null}
      <EngineTable
        table={{ ...needs.table, words: { ...needs.table.words, title } }}
        onLink={(href) => void navigate(href)}
        headed
      />
    </div>
  );
}

/** Open, acknowledged, snoozed and resolved as one filter, each with its count. */
function StatusFilter({
  counts,
  value,
  onChange,
}: {
  counts: Record<Status, number>;
  value: Status;
  onChange: (status: Status) => void;
}) {
  const { t } = useTranslation();
  return (
    <Segmented<Status>
      label={t('v2d.inbox.filter')}
      options={INBOX_STATUSES.map((key) => ({
        key,
        label: fill(t('v2d.inbox.filterCount'), {
          label: t(`v2d.inbox.status.${key}`),
          n: counts[key],
        }),
      }))}
      value={value}
      onChange={onChange}
    />
  );
}

/**
 * "What needs you now" (ADR 0072 decision 3, wireframe S01): one list of every action, biggest first, with the
 * acknowledged, snoozed and resolved ones behind a status filter, then the desk's tickets past their clock. `extra` is
 * the seam for the server's inbox (`GET /api/v1/analytics/insights`): its items join the list in the same order.
 */
export function Inbox({
  items,
  extra = [],
  needs,
  title,
}: {
  items: readonly InboxItem[];
  extra?: readonly InboxItem[];
  /** The tickets past their clock under the list; none in the Action Center, which leaves them parked. */
  needs?: NeedsModel;
  /** The heading; else the tickets' own ("What needs you now"). */
  title?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status>('open');
  const all = inboxOf(items, extra);
  const counts = statusCounts(all);
  const shown = all.filter((item) => item.status === status);
  const go = (id: string) => {
    const item = shown.find((x) => x.id === id);
    if (item) void navigate(item.action.to);
  };
  const words = {
    why: t('v2d.inbox.why'),
    // The size carries its own unit; the row's separate per-month word stays empty.
    perMonth: '',
    stripCaption: '',
  };
  return (
    <Panel
      title={title ?? needs?.title ?? ''}
      sub={t('v2d.inbox.sub')}
      aside={<StatusFilter counts={counts} value={status} onChange={setStatus} />}
    >
      <div className="v2-stack v2-gap-12">
        <p className="v2-sub v2-num" aria-live="polite" aria-atomic="true">
          {shown.length === 1
            ? t('v2d.inbox.count.one')
            : fill(t('v2d.inbox.count'), { n: shown.length })}
        </p>
        {shown.length === 0 ? <p>{t('v2d.inbox.empty')}</p> : null}
        {shown.map((item) => (
          <DecisionRow
            key={item.id}
            d={rowOf(item, (key, values) => t(key, { ...values }) as string)}
            words={words}
            selected={false}
            onOpen={go}
            onDecide={go}
            onUndo={go}
          />
        ))}
        {needs ? <Tickets needs={needs} /> : null}
      </div>
    </Panel>
  );
}
