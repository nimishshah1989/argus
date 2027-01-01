import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { holds } from '../../../data/index.js';
import { tierClass } from '../../../ui/v2/button.js';
import { Panel } from '../../../ui/v2/panel.js';
import { fixPageHref } from '../desk/fix-model.js';
import { ticketManuals } from './api.js';
import { LockoutNote } from './LockoutNote.js';
import { ManualRows } from './ManualRows.js';
import { PagePreview } from './PagePreview.js';
import { strongMatch } from './model.js';
import './manual.css';

/**
 * "Manual says" on an open breakdown (ADR 0166): the one manual row that matches it well (the alarm it names, or an
 * alarm whose title shares its words), with no AI and nothing sent anywhere, and a button to ask the manual more.
 * Nothing is drawn when no row matches well: a wrong row sends a mechanic the wrong way.
 */
export function TicketManualCard(props: {
  ticket: {
    id: string;
    kind: string;
    status: string;
    raisedChannel?: string | null;
    machineId: string | null;
    problem: string;
  };
  me: { role: string } | null | undefined;
}) {
  const { id, machineId, problem } = props.ticket;
  if (!isOpenBreakdown(props.ticket) || !machineId || !holds(props.me?.role, 'manuals.ask'))
    return null;
  return <Card ticketId={id} machineId={machineId} problem={problem} />;
}

const NOT_FAULTS = new Set(['pm', 'task']);
const OPEN = new Set(['open', 'working', 'waiting']);
/** Breakdowns still being worked: a PM or a task names work to do, and a closed one needs no help. */
const isOpenBreakdown = (t: { kind: string; status: string; raisedChannel?: string | null }) =>
  t.kind !== 'general' && OPEN.has(t.status) && !NOT_FAULTS.has(t.raisedChannel ?? '');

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
  const best = strongMatch(p.problem, data.alarms, data.search.found ? data.search.hits : []);
  if (!best) return null;
  return (
    <Panel title={t('manual.ticketHeading')}>
      <div className="v2-manual-body">
        <div className="v2-stack v2-gap-12">
          <LockoutNote />
          <ManualRows hits={[best.hit]} most={1} />
          <Link
            className={tierClass('secondary', true)}
            to={fixPageHref({ machineId: p.machineId, q: p.problem })}
          >
            {t('manual.askAbout')}
          </Link>
        </div>
        {best.hit.picture ? (
          <PagePreview documentId={best.hit.documentId} page={best.hit.page} />
        ) : null}
      </div>
    </Panel>
  );
}
