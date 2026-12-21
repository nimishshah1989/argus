import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import type { Message, ThreadSummary } from '@uptimo/shared';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getMe, raiseTicket, type CommandBody } from '../../../api.js';
import { holds, useCommand } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { StatusPill } from '../../../ui/v2/status-pill.js';
import { EVENT_LABEL_KEYS, EVENT_TONES } from '../ticket/adapter-history.js';
import { PILL_TONE } from '../ticket/parts/StatusTag.js';
import * as api from './api.js';
import { assignable, chatHref, namedAsk, raisable, ticketChip, whenLabel } from './model.js';

const TICKET_GROUP = 'ticket' as const;

/**
 * A ticket event told in the ticket's chat (ADR 0160): who did what, when, with the dot colour the ticket page's
 * History uses. Not a bubble: nobody wrote it, nobody can edit it.
 */
export function EventLine({ m, nameOf }: { m: Message; nameOf: (personId: string) => string }) {
  const { t } = useTranslation();
  const event = m.event ?? '';
  const label = t(EVENT_LABEL_KEYS[event] ?? 'chat.event');
  return (
    <li className="v2-chat-event" data-tone={PILL_TONE[EVENT_TONES[event] ?? 'muted']}>
      <span className="v2-chat-event-what">
        {m.authorName ? `${m.authorName} · ${label}` : label}
      </span>
      {m.eventPersonId ? (
        <span className="v2-chat-event-note">
          {t('detail.timeline.assignTo', { name: nameOf(m.eventPersonId) })}
        </span>
      ) : null}
      {m.body ? <span className="v2-chat-event-note">{m.body}</span> : null}
      <time className="v2-chat-event-when" dateTime={m.createdAt}>
        {whenLabel(m.createdAt, new Date())}
      </time>
    </li>
  );
}

/** The open chat's corner: the ticket's status chip on a ticket chat, Back on a phone, Mute. */
export function Head({
  id,
  muted,
  ticket,
  onBack,
}: {
  id: string;
  muted: boolean;
  ticket: ThreadSummary['ticket'];
  onBack?: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const mute = useMutation({
    mutationFn: () => api.setMute(id, !muted),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['chat'] }),
  });
  const chip = ticketChip(ticket);
  return (
    <div className="v2-chat-head-acts">
      {chip ? <StatusPill group={TICKET_GROUP} id={chip} /> : null}
      {onBack ? (
        <span className="v2-chat-back">
          <Button onClick={onBack}>{t('chat.back')}</Button>
        </span>
      ) : null}
      <Button disabled={mute.isPending} onClick={() => mute.mutate()}>
        {muted ? t('chat.unmute') : t('chat.mute')}
      </Button>
    </div>
  );
}

type Ask = {
  ticketId: string;
  ticket: ThreadSummary['ticket'];
  m: Message;
  me: string | null;
  /** The name of anyone the chat can name. */
  nameOf: (personId: string) => string;
};

/**
 * Under a message that names people in a ticket's chat: for the person named, one tap to take the ticket or join its
 * crew (ADR 0161); for a supervisor or above, one tap to ask each person named to take it (ADR 0162). Both go
 * through the ticket's own commands; a mention never puts anyone on a ticket by itself.
 */
export function NamedAsk(p: Ask) {
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const assign = assignable(p.ticket, p.m, p.me, holds(me?.role, 'tickets.assign'));
  const ask = namedAsk(p.ticket, p.m, p.me);
  if (!ask && assign.length === 0) return null;
  return (
    <span className="v2-chat-ask">
      {ask ? <SelfAsk {...p} ask={ask} /> : null}
      {assign.map((personId) => (
        <AssignAsk key={personId} {...p} personId={personId} />
      ))}
    </span>
  );
}

/** One tap runs the command; a refusal (a lockout to confirm, a role that may not work) offers the ticket page. */
function useTicketTap(ticketId: string) {
  const client = useQueryClient();
  const command = useCommand();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = async (action: 'start' | 'join' | 'assign', body: CommandBody) => {
    setBusy(true);
    const done = await command.run(ticketId, action, body);
    setBusy(false);
    setFailed(!done);
    if (done) void client.invalidateQueries({ queryKey: ['chat'] });
  };
  return { busy, failed, run };
}

function OpenTicket({ ticketId }: { ticketId: string }) {
  const { t } = useTranslation();
  return (
    <Link className="v2-chat-act" to={`/desk/${ticketId}`}>
      {t('chat.ask.open')}
    </Link>
  );
}

function SelfAsk({ ticketId, ask }: Ask & { ask: 'take' | 'join' }) {
  const { t } = useTranslation();
  const tap = useTicketTap(ticketId);
  const go = () =>
    void (ask === 'take' ? tap.run('start', {}) : tap.run('join', { role: 'support' }));
  return (
    <>
      <Button primary disabled={tap.busy} onClick={go}>
        {ask === 'take' ? t('chat.ask.take') : t('chat.ask.join')}
      </Button>
      {tap.failed ? <OpenTicket ticketId={ticketId} /> : null}
    </>
  );
}

function AssignAsk({ ticketId, nameOf, personId }: Ask & { personId: string }) {
  const { t } = useTranslation();
  const tap = useTicketTap(ticketId);
  const go = () => void tap.run('assign', { toPersonId: personId });
  return (
    <>
      <Button disabled={tap.busy} onClick={go}>
        {t('chat.ask.assign', { name: nameOf(personId) })}
      </Button>
      {tap.failed ? <OpenTicket ticketId={ticketId} /> : null}
    </>
  );
}

/**
 * Under a message in a machine's chat (ADR 0163): "Raise ticket", then stopped or running with a need, and the
 * message's words become the ticket's problem. The reader is the reporter; the new ticket's chat opens. A machine
 * already reported gets the ticket page instead, as on the floor.
 */
export function RaiseAsk({ machineId, m }: { machineId: string; m: Message }) {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const client = useQueryClient();
  const [choosing, setChoosing] = useState(false);
  const raise = useMutation({
    mutationFn: async (kind: 'stopped' | 'support') => {
      const { ticket } = await raiseTicket({ kind, machineId, problem: (m.body ?? '').trim() });
      return api.openWork('ticket', ticket.id);
    },
    onSuccess: (chat) => {
      void client.invalidateQueries({ queryKey: ['chat'] });
      void client.invalidateQueries({ queryKey: ['state'] });
      void navigate(chatHref(pathname, chat.id));
    },
  });
  if (!raisable('machine', m, holds(me?.role, 'tickets.raise'))) return null;
  if (!choosing)
    return (
      <span className="v2-chat-ask">
        <Button onClick={() => setChoosing(true)}>{t('chat.raise')}</Button>
      </span>
    );
  return (
    <RaiseChoice
      busy={raise.isPending}
      failed={raise.isError}
      onPick={(kind) => raise.mutate(kind)}
    />
  );
}

function RaiseChoice(p: {
  busy: boolean;
  failed: boolean;
  onPick: (kind: 'stopped' | 'support') => void;
}) {
  const { t } = useTranslation();
  const stopped = () => p.onPick('stopped');
  const support = () => p.onPick('support');
  return (
    <span className="v2-chat-ask">
      <Button primary disabled={p.busy} onClick={stopped}>
        {t('reportFloor.stopped')}
      </Button>
      <Button disabled={p.busy} onClick={support}>
        {t('reportFloor.support')}
      </Button>
      {p.failed ? <span className="v2-sub">{t('chat.raise.failed')}</span> : null}
    </span>
  );
}
