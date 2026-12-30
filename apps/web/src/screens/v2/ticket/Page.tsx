import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getBrand, getConfig, getMe, getTicket } from '../../../api.js';
import { errorMessage } from '../../../components/format.js';
import { useCommand } from '../../../data/index.js';
import { BackLink } from '../../../ui/v2/back-button.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { DeskWho, useDeskNav } from '../desk/Frame.js';
import { OfflineNotice, SyncStatus } from '../desk/parts.js';
import { EntityShell } from '../entity/EntityShell.js';
import { ticketModel } from './adapter.js';
import { CloseFlow } from './close/CloseFlow.js';
import type { TicketModel } from './model.js';
import { opensOnChecklist } from './pm-open.js';
import { TicketView } from './View.js';

/** The Desk's Open list, by the name Back gives it: its header says only "Open". */
const DESK = '/desk';

/**
 * Over the ticket: the way back and the sync pill. Beside a desk list (`from`) Back closes the ticket and leaves the
 * list; as a page of its own it is the kit's Back, named for the page the ticket was opened from (Bhaven's video, 30
 * Dec: from the Breakdown log it said "Open tickets" and went to the Desk), and the Desk when nothing is behind it.
 */
function BackRow({ from }: { from?: string }) {
  const { t } = useTranslation();
  const open = t('detail.back');
  return (
    <p className="v2-desk-sync">
      {from === undefined ? (
        <BackLink home={DESK} homeLabel={open} names={{ [DESK]: open }} />
      ) : (
        <Link to={from} className="v2-btn v2-btn-ghost">
          {`← ${open}`}
        </Link>
      )}
      <SyncStatus />
    </p>
  );
}

const heading = (model: TicketModel | undefined): string | undefined =>
  model ? [model.title, model.ref].filter(Boolean).join(' · ') : undefined;

/** What the ticket page reads, and the model over it once the ticket is here. */
function useTicketData(id: string) {
  const { t } = useTranslation();
  const detail = useQuery({
    queryKey: ['ticket', id],
    queryFn: () => getTicket(id),
    enabled: Boolean(id),
  });
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const brand = useQuery({
    queryKey: ['brand'],
    queryFn: getBrand,
    staleTime: Infinity,
    retry: false,
  });
  const user = me.data?.user;
  const model = detail.data
    ? ticketModel(
        {
          detail: detail.data,
          config: config.data,
          me: user,
          now: new Date().toISOString(),
          brand: brand.data?.company,
        },
        t,
      )
    : undefined;
  return { detail, config: config.data, user, model };
}
type TicketData = ReturnType<typeof useTicketData>;

/** The ticket, the close flow in its place, or what stands in for it: loading, or the error with Try again. */
function TicketBody({ data }: { data: TicketData }): ReactNode {
  const { detail, config, user, model } = data;
  const { run, error, pending } = useCommand();
  const [flow, setFlow] = useState<'close' | 'late' | null>(null);
  // A PM job being worked opens on its checklist once per visit; Back from the form stays on the job.
  const [opened, setOpened] = useState<string | null>(null);
  const autoOpen =
    detail.data && opensOnChecklist(detail.data, user) ? detail.data.ticket.id : null;
  useEffect(() => {
    if (autoOpen === null || autoOpen === opened) return;
    setOpened(autoOpen);
    setFlow('close');
  }, [autoOpen, opened]);
  const personId = user?.actingPersonId;
  if (flow && detail.data && config && personId) {
    const ticketId = detail.data.ticket.id;
    return (
      <CloseFlow
        detail={detail.data}
        config={config}
        personId={personId}
        mode={flow}
        pending={pending}
        error={error}
        command={(action, body) => run(ticketId, action, body)}
        onExit={() => setFlow(null)}
      />
    );
  }
  if (model && detail.data)
    return (
      <TicketView
        model={model}
        detail={detail.data}
        config={config}
        me={user}
        run={run}
        pending={pending}
        error={error}
        onFlow={setFlow}
      />
    );
  if (!detail.error) return <Skeleton />;
  return (
    <>
      <ErrorState onRetry={() => void detail.refetch()} />
      <p className="v2-sub">{errorMessage(detail.error)}</p>
    </>
  );
}

/**
 * `/desk/:id` (the live wiring, S29): reads `['ticket', id]`, `['config']`, `['me']` and the brand, runs commands
 * through `useCommand`, opens the close flow in place, and shows loading and error (with Try again). By link it is
 * a full page in the v2 Shell; `embedded` is the same page in the desk's side panel beside the list (`from`).
 */
export function TicketPage({
  embedded = false,
  from = DESK,
}: {
  embedded?: boolean;
  from?: string;
}): ReactNode {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const data = useTicketData(id);
  const nav = useDeskNav(data.user?.role);
  if (embedded)
    return (
      <section aria-label={t('deskWide.ticket')} className="v2-desk">
        <BackRow from={from} />
        {data.model ? <h2 className="v2-h2">{heading(data.model)}</h2> : null}
        <TicketBody data={data} />
      </section>
    );
  return (
    <DeskWho>
      <EntityShell nav={nav} title={heading(data.model) ?? t('deskWide.ticket')}>
        <div className="v2-desk">
          <BackRow />
          <OfflineNotice />
          <TicketBody data={data} />
        </div>
      </EntityShell>
    </DeskWho>
  );
}
