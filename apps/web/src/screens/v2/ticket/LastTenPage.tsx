import type { ReactNode } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import {
  getConfig,
  getMe,
  getTicket,
  listTickets,
  type Config,
  type Ticket,
} from '../../../api.js';
import { machineLabel } from '../../../components/format.js';
import { Panel } from '../../../ui/v2/panel.js';
import { DeskWho, useDeskNav } from '../desk/Frame.js';
import { EntityShell } from '../entity/EntityShell.js';
import { lastTimeOf, recentOf } from './last-time.js';
import { LastTimeFacts } from './parts/LastTimeCard.js';

/** How many earlier breakdowns the page lists (Bhaven's review row 77: "View last 10 breakdowns"). */
export const LAST_COUNT = 10;

const ticketPath = (id: string): string => `/desk/${encodeURIComponent(id)}`;

/** The machine's closed breakdowns before this ticket, then each one's detail for what was done and by whom. */
function useLastTen(ticket: Ticket | undefined) {
  const machineId = ticket?.machineId ?? '';
  const closed = useQuery({
    queryKey: ['last-ten', machineId],
    queryFn: () =>
      listTickets({ machineId, status: ['closed'], kind: ['stopped', 'support'], limit: 40 }),
    enabled: machineId !== '',
    staleTime: 60_000,
  });
  const recent = ticket && closed.data ? recentOf(ticket, closed.data.items, LAST_COUNT) : [];
  const details = useQueries({
    queries: recent.map((earlier) => ({
      queryKey: ['ticket', earlier.id],
      queryFn: () => getTicket(earlier.id),
      staleTime: 60_000,
    })),
  });
  return { closed, recent, details };
}

function List({ ticket, config }: { ticket: Ticket; config?: Config }): ReactNode {
  const { t } = useTranslation();
  const { closed, recent, details } = useLastTen(ticket);
  if (closed.error) return <p className="v2-sub">{t('lastTime.failed')}</p>;
  if (closed.isPending) return <p className="v2-sub">{t('lastTime.loading')}</p>;
  if (recent.length === 0) return <p className="v2-sub">{t('lastTime.none')}</p>;
  return (
    <ol className="v2-stack v2-ticket-gap" aria-label={t('lastTime.lastTenTitle')}>
      {recent.map((earlier, i) => {
        const detail = details[i]?.data;
        return (
          <li key={earlier.id}>
            <Panel title={t('lastTime.nth', { n: i + 1, ref: earlier.ref })}>
              {detail ? (
                <LastTimeFacts last={lastTimeOf(ticket, detail)} config={config} />
              ) : (
                <p className="v2-sub">
                  {details[i]?.error ? t('lastTime.failed') : t('lastTime.loading')}
                </p>
              )}
            </Panel>
          </li>
        );
      })}
    </ol>
  );
}

function Body({ id }: { id: string }): ReactNode {
  const { t } = useTranslation();
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig }).data;
  const current = useQuery({
    queryKey: ['ticket', id],
    queryFn: () => getTicket(id),
    enabled: id !== '',
  });
  const ticket = current.data?.ticket;
  if (current.error) return <p className="v2-sub">{t('lastTime.failed')}</p>;
  if (!ticket) return <p className="v2-sub">{t('common.loading')}</p>;
  return (
    <>
      <p className="v2-sub">
        {t('lastTime.lastTenSub', {
          machine: machineLabel(ticket, config?.machines),
          ref: ticket.ref,
          n: LAST_COUNT,
        })}
      </p>
      <p>
        <Link to={ticketPath(ticket.id)} className="v2-btn v2-btn-secondary v2-btn-small">
          {t('lastTime.backToTicket', { ref: ticket.ref })}
        </Link>
      </p>
      {ticket.machineId === null ? (
        <p className="v2-sub">{t('lastTime.none')}</p>
      ) : (
        <List ticket={ticket} {...(config ? { config } : {})} />
      )}
    </>
  );
}

/**
 * `/desk/<id>/last` (Bhaven's review row 77): the machine's last 10 closed breakdowns before this ticket, newest
 * first, each with what failed, what was done, spares, repair time, who did it and whether it reads like this
 * problem, as one full page. Read from the machine's ticket history; nothing new is stored.
 */
export function LastTenPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const nav = useDeskNav(role);
  return (
    <DeskWho>
      <EntityShell nav={nav} title={t('lastTime.lastTenTitle')}>
        <div className="v2-desk">
          <Body id={id} />
        </div>
      </EntityShell>
    </DeskWho>
  );
}
