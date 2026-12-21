import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { getTicket, listTickets, type Config, type Ticket } from '../../../../api.js';
import { elapsedLabel, formatDateTime, peopleNames } from '../../../../components/format.js';
import { KeyPill } from '../../../../ui/v2/key-pill.js';
import { Panel } from '../../../../ui/v2/panel.js';
import { formatMinutes } from '../../../../ui/v2/format.js';
import { lastTimeOf, previousOf, type LastTime, type Verdict } from '../last-time.js';
import { Facts } from './Facts.js';

const VERDICT_TONE = { repeat: 'loss', new: 'plan', unsure: 'neutral' } as const;
const VERDICT_KEY: Record<Verdict, string> = {
  repeat: 'lastTime.repeat',
  new: 'lastTime.new',
  unsure: 'lastTime.unsure',
};

/** The machine's closed breakdowns (the newest few are enough), then the latest one before this ticket in full. */
function usePrevious(ticket: Ticket) {
  const machineId = ticket.machineId ?? '';
  const closed = useQuery({
    queryKey: ['last-time', machineId],
    queryFn: () =>
      listTickets({ machineId, status: ['closed'], kind: ['stopped', 'support'], limit: 20 }),
    enabled: machineId !== '',
    staleTime: 60_000,
  });
  const previous = closed.data ? previousOf(ticket, closed.data.items) : null;
  const detail = useQuery({
    queryKey: ['ticket', previous?.id],
    queryFn: () => getTicket(previous?.id ?? ''),
    enabled: previous !== null,
  });
  return { closed, previous, detail };
}

/** The facts of one earlier breakdown, with its link; shared with the last-10 page (row 77). */
export function LastTimeFacts({ last, config }: { last: LastTime; config?: Config }): ReactNode {
  const { t } = useTranslation();
  const names = peopleNames(config?.people);
  const nameOf = (id: string) => names[id] ?? '—';
  const who = last.people
    .map((p) =>
      p.support ? t('lastTime.support', { name: nameOf(p.personId) }) : nameOf(p.personId),
    )
    .join(', ');
  const none = t('lastTime.notWritten');
  return (
    <>
      <p>
        <KeyPill text={t(VERDICT_KEY[last.verdict])} tone={VERDICT_TONE[last.verdict]} />
      </p>
      <Facts
        rows={[
          {
            label: t('lastTime.when'),
            value: t('lastTime.whenValue', {
              date: formatDateTime(last.reportedAt, config?.timeZone, true),
              ago: elapsedLabel(last.reportedAt),
            }),
          },
          { label: t('lastTime.problem'), value: last.problem },
          { label: t('lastTime.action'), value: last.action ?? none },
          { label: t('lastTime.spares'), value: last.spares ?? none },
          { label: t('lastTime.hours'), value: formatMinutes(last.repairMin) },
          { label: t('lastTime.who'), value: who || none },
        ]}
      />
      <Link to={`/desk/${last.ticketId}`} className="v2-link">
        {`${t('lastTime.open')} · ${last.ref}`}
      </Link>
    </>
  );
}

/** Where the machine's last 10 breakdowns open from this ticket (Bhaven's review row 77). */
export const lastTenPath = (ticketId: string): string =>
  `/desk/${encodeURIComponent(ticketId)}/last`;

/**
 * "Last time on this machine" (Bhaven's review row 76), on a breakdown being started or worked: the machine's
 * previous breakdown (when, problem, what was done, spares, repair time, who) and whether this one reads like the
 * same problem or a new kind. Read from the machine's ticket history; nothing new is stored.
 */
export function LastTimeCard({ ticket, config }: { ticket: Ticket; config?: Config }): ReactNode {
  const { t } = useTranslation();
  const { closed, previous, detail } = usePrevious(ticket);
  let body: ReactNode;
  if (closed.error || detail.error) body = <p className="v2-sub">{t('lastTime.failed')}</p>;
  else if (closed.isPending || (previous && detail.isPending))
    body = <p className="v2-sub">{t('lastTime.loading')}</p>;
  else if (!previous || !detail.data) body = <p className="v2-sub">{t('lastTime.none')}</p>;
  else
    body = (
      <>
        <LastTimeFacts last={lastTimeOf(ticket, detail.data)} config={config} />
        <p>
          <Link to={lastTenPath(ticket.id)} className="v2-btn v2-btn-secondary v2-btn-small">
            {t('lastTime.lastTen')}
          </Link>
        </p>
      </>
    );
  return <Panel title={t('lastTime.title')}>{body}</Panel>;
}
