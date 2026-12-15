import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import type { Message, ThreadSummary } from '@uptimo/shared';
import { Link } from 'react-router-dom';
import { useCommand } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { StatusPill } from '../../../ui/v2/status-pill.js';
import { EVENT_LABEL_KEYS, EVENT_TONES } from '../ticket/adapter-history.js';
import { PILL_TONE } from '../ticket/parts/StatusTag.js';
import * as api from './api.js';
import { namedAsk, ticketChip, whenLabel } from './model.js';

const TICKET_GROUP = 'ticket' as const;

/**
 * A ticket event told in the ticket's chat (ADR 0160): who did what, when, with the dot colour the ticket page's
 * History uses. Not a bubble: nobody wrote it, nobody can edit it.
 */
export function EventLine({ m }: { m: Message }) {
  const { t } = useTranslation();
  const event = m.event ?? '';
  const label = t(EVENT_LABEL_KEYS[event] ?? 'chat.event');
  return (
    <li className="v2-chat-event" data-tone={PILL_TONE[EVENT_TONES[event] ?? 'muted']}>
      <span className="v2-chat-event-what">
        {m.authorName ? `${m.authorName} · ${label}` : label}
      </span>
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

/**
 * Under a message that names you in a ticket's chat (ADR 0161): one tap to take the ticket or join its crew, through
 * the ticket's own Start and Join. A mention never puts anyone on a ticket by itself. When the ticket refuses (a
 * lockout to confirm, a role that may not work), the ticket page is one tap away.
 */
export function NamedAsk({
  ticketId,
  ticket,
  m,
  me,
}: {
  ticketId: string;
  ticket: ThreadSummary['ticket'];
  m: Message;
  me: string | null;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const command = useCommand();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ask = namedAsk(ticket, m, me);
  const act = async () => {
    setBusy(true);
    const done =
      ask === 'take'
        ? await command.run(ticketId, 'start', {})
        : await command.run(ticketId, 'join', { role: 'support' });
    setBusy(false);
    setFailed(!done);
    if (done) void client.invalidateQueries({ queryKey: ['chat'] });
  };
  if (!ask) return null;
  return (
    <span className="v2-chat-ask">
      <Button primary disabled={busy} onClick={() => void act()}>
        {ask === 'take' ? t('chat.ask.take') : t('chat.ask.join')}
      </Button>
      {failed ? (
        <Link className="v2-chat-act" to={`/desk/${ticketId}`}>
          {t('chat.ask.open')}
        </Link>
      ) : null}
    </span>
  );
}
