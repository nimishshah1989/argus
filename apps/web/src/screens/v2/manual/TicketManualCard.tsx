import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { ManualHit } from '@uptimo/shared/manual-library';
import { holds } from '../../../data/index.js';
import { tierClass } from '../../../ui/v2/button.js';
import { Panel } from '../../../ui/v2/panel.js';
import { fixPageHref } from '../desk/fix-model.js';
import { ticketManuals } from './api.js';
import { pageHref, readable, withoutRepeats } from './model.js';
import './manual.css';

/**
 * "Manual says" on a breakdown (ADR 0166): the alarm the ticket names, as its manual row, and the passages for its
 * problem, with no AI and nothing sent anywhere. Drawn only when the machine's manuals hold something for it.
 */
export function TicketManualCard(props: {
  ticket: {
    id: string;
    kind: string;
    raisedChannel?: string | null;
    machineId: string | null;
    problem: string;
  };
  me: { role: string } | null | undefined;
}) {
  const { id, machineId, problem } = props.ticket;
  // Breakdowns only: a PM or a task names work to do, not a fault the manual explains.
  if (!isBreakdown(props.ticket) || !machineId || !holds(props.me?.role, 'manuals.ask'))
    return null;
  return <Card ticketId={id} machineId={machineId} problem={problem} />;
}

const NOT_FAULTS = new Set(['pm', 'task']);
const isBreakdown = (t: { kind: string; raisedChannel?: string | null }): boolean =>
  t.kind !== 'general' && !NOT_FAULTS.has(t.raisedChannel ?? '');

function Card(p: { ticketId: string; machineId: string; problem: string }) {
  const { t } = useTranslation();
  const found = useQuery({
    queryKey: ['ticket-manual', p.ticketId],
    queryFn: () => ticketManuals(p.ticketId),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const data = found.data;
  if (!data || data.search.manuals === 0) return null;
  const alarmIds = new Set(data.alarms.map((h) => h.id));
  const passages = data.search.found
    ? data.search.hits
        .filter((h) => !alarmIds.has(h.id))
        .slice(0, 3 - Math.min(data.alarms.length, 2))
    : [];
  const rows = withoutRepeats([...data.alarms.slice(0, 2), ...passages]);
  if (rows.length === 0) return null;
  return (
    <Panel title={t('manual.ticketHeading')}>
      <ol className="v2-manual-hits">
        {rows.map((h) => (
          <Row key={h.id} hit={h} />
        ))}
      </ol>
      <Link
        className={tierClass('secondary', true)}
        to={fixPageHref({ machineId: p.machineId, q: p.problem })}
      >
        {t('manual.askAbout')}
      </Link>
    </Panel>
  );
}

function Row({ hit }: { hit: ManualHit }) {
  const { t } = useTranslation();
  return (
    <li className="v2-manual-hit">
      {hit.code && hit.kind === 'alarm' ? (
        <strong>{t('manual.alarm', { code: hit.code })}</strong>
      ) : null}
      <p className="v2-manual-text">{readable(hit.text, hit.kind === 'alarm')}</p>
      <Link className="v2-manual-where" to={pageHref(hit.documentId, hit.page)}>
        {t('manual.where', { title: hit.title, page: hit.page })}
      </Link>
    </li>
  );
}
