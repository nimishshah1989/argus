import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { Message, MessagesReply, ThreadSummary } from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import * as api from './api.js';
import { AttachButton, Attachments } from './Files.js';
import { useTypingSignal } from './presence.js';
import { clientKey, mentionsIn, stillYours, tickOf, whenLabel, withMentions } from './model.js';

/** An open chat is read again every 5 seconds when the live stream is down, every 30 when it is up (ADR 0128). */
const OPEN_MS = 5_000;
const OPEN_LIVE_MS = 30_000;
const PERSON = 'person' as const;
const ONE_TICK = '✓';
const TWO_TICKS = '✓✓';

function Ticks({ m }: { m: Message }) {
  const { t } = useTranslation();
  const tick = tickOf(m);
  const text =
    tick === 'all'
      ? t('chat.tick.all')
      : tick === 'some'
        ? t('chat.tick.some', { read: m.readBy, of: m.recipients })
        : tick === 'delivered'
          ? t('chat.tick.delivered')
          : t('chat.tick.sent');
  return (
    <span className="v2-chat-tick" data-tick={tick}>
      {tick === 'sent' ? ONE_TICK : TWO_TICKS} {text}
    </span>
  );
}

function Body({ id, m, names }: { id: string; m: Message; names: string[] }) {
  const { t } = useTranslation();
  if (!m.deleted && m.files.length > 0) return <Attachments id={id} files={m.files} />;
  if (m.deleted || m.body === null)
    return <span className="v2-chat-gone">{t('chat.withdrawn')}</span>;
  return (
    <span className="v2-chat-text">
      {withMentions(m.body, names).map((part, i) =>
        part.at ? (
          <mark key={i} className="v2-chat-at">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </span>
  );
}

type Acts = {
  onEdit: (m: Message) => void;
  onWithdraw: (m: Message) => void;
  mayWithdrawAll: boolean;
};

function Meta({
  m,
  mine,
  own,
  canWithdraw,
  acts,
}: {
  m: Message;
  mine: boolean;
  own: boolean;
  canWithdraw: boolean;
  acts: Acts;
}) {
  const { t } = useTranslation();
  return (
    <span className="v2-chat-meta">
      {whenLabel(m.createdAt, new Date())}
      {m.edited && !m.deleted ? ` · ${t('chat.edited')}` : ''}
      {mine && !m.deleted ? <Ticks m={m} /> : null}
      {own && m.files.length === 0 ? (
        <button type="button" className="v2-chat-act" onClick={() => acts.onEdit(m)}>
          {t('chat.edit')}
        </button>
      ) : null}
      {canWithdraw ? (
        <button type="button" className="v2-chat-act" onClick={() => acts.onWithdraw(m)}>
          {t('chat.withdraw')}
        </button>
      ) : null}
    </span>
  );
}

function Bubble({
  id,
  m,
  me,
  names,
  acts,
}: {
  id: string;
  m: Message;
  me: string | null;
  names: string[];
  acts: Acts;
}) {
  const mine = m.authorPersonId === me;
  const own = stillYours(m, me, new Date());
  const canWithdraw = !m.deleted && (own || acts.mayWithdrawAll);
  return (
    <li className="v2-chat-msg" data-mine={mine || undefined}>
      {!mine && m.authorPersonId ? (
        <EntityChip kind={PERSON} id={m.authorPersonId} label={m.authorName ?? ''} />
      ) : null}
      <div className="v2-chat-box">
        <Body id={id} m={m} names={names} />
        <Meta m={m} mine={mine} own={own} canWithdraw={canWithdraw} acts={acts} />
      </div>
    </li>
  );
}

/** One chat: its messages (newest at the foot), the reader's ticks, and the box to write in. */
export function Conversation({
  id,
  me,
  isAdmin,
  live,
  typing,
  online,
  onBack,
  title,
}: {
  id: string;
  me: string | null;
  isAdmin: boolean;
  /** Whether the live stream is open: then the chat is polled only as a safety net. */
  live: boolean;
  /** Who is typing in this chat now, and who has Chat open (ADR 0129). */
  typing: readonly string[];
  online: readonly string[];
  /** Chat's own page has a way back to the list below a laptop; a chat inside a ticket or machine page does not. */
  onBack?: () => void;
  /** In place of the chat's own name: a ticket or machine page names what it is about (ADR 0156). */
  title?: string;
}) {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: api.messagesKey(id),
    queryFn: () => api.getMessages(id),
    refetchInterval: live ? OPEN_LIVE_MS : OPEN_MS,
  });
  const members = useQuery({
    queryKey: api.membersKey(id),
    queryFn: () => api.getMembers(id),
  });
  useReadMarker(id, q.data);
  if (q.isPending) return <Skeleton blocks={3} />;
  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  const { thread, messages } = q.data;
  const people = members.data?.members ?? [];
  const names = people.map((p) => p.name);
  return (
    <Panel
      title={title ?? thread.title}
      sub={subOf(t, { kind: thread.kind, people, me, typing, online })}
      aside={<Head id={id} muted={thread.muted} onBack={onBack} />}
      flush
    >
      <Thread
        id={id}
        messages={messages}
        me={me}
        names={names}
        isAdmin={isAdmin}
        people={people}
        canPost={thread.canPost}
      />
    </Panel>
  );
}

/** Under the chat's name: who is typing, else a room's head count, else whether the other person is online. */
function subOf(
  t: TFunction,
  at: {
    kind: ThreadSummary['kind'];
    people: { personId: string; name: string }[];
    me: string | null;
    typing: readonly string[];
    online: readonly string[];
  },
): string | undefined {
  const others = at.people.filter((p) => p.personId !== at.me);
  const typers = others.filter((p) => at.typing.includes(p.personId)).map((p) => p.name);
  if (typers.length > 0) return t('chat.typing', { name: typers.join(', ') });
  if (at.kind !== 'direct') return t('chat.people', { count: at.people.length });
  return others.some((p) => at.online.includes(p.personId)) ? t('chat.online') : undefined;
}

function Head({ id, muted, onBack }: { id: string; muted: boolean; onBack?: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const mute = useMutation({
    mutationFn: () => api.setMute(id, !muted),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['chat'] }),
  });
  return (
    <div className="v2-chat-head-acts">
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

/** Marks the newest message read once it is on screen, so ticks and unread counts move for everyone. */
function useReadMarker(id: string, data: MessagesReply | undefined): void {
  const client = useQueryClient();
  const newest = data?.messages.at(-1)?.seq ?? 0;
  const marked = data?.thread.lastReadSeq ?? 0;
  useEffect(() => {
    if (newest > marked)
      void api
        .markRead(id, newest)
        .then(() => client.invalidateQueries({ queryKey: api.THREADS_KEY }));
  }, [id, newest, marked, client]);
}

function Thread({
  id,
  messages,
  me,
  names,
  isAdmin,
  people,
  canPost,
}: {
  id: string;
  messages: Message[];
  me: string | null;
  names: string[];
  isAdmin: boolean;
  people: { personId: string; name: string }[];
  canPost: boolean;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const end = useRef<HTMLLIElement>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const refresh = () => void client.invalidateQueries({ queryKey: ['chat'] });
  const withdraw = useMutation({
    mutationFn: (m: Message) => api.withdraw(id, m.id),
    onSuccess: refresh,
  });
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);
  const acts: Acts = {
    onEdit: setEditing,
    onWithdraw: (m) => withdraw.mutate(m),
    mayWithdrawAll: isAdmin,
  };
  return (
    <>
      <ol className="v2-chat-msgs" aria-live="polite">
        {messages.map((m) => (
          <Bubble key={m.id} id={id} m={m} me={me} names={names} acts={acts} />
        ))}
        <li ref={end} aria-hidden="true" />
      </ol>
      {canPost ? (
        <Composer
          id={id}
          me={me}
          people={people}
          editing={editing}
          onDone={() => setEditing(null)}
        />
      ) : (
        <p className="v2-sub v2-chat-readonly">{t('chat.announce.readOnly')}</p>
      )}
    </>
  );
}

function Composer({
  id,
  me,
  people,
  editing,
  onDone,
}: {
  id: string;
  me: string | null;
  people: { personId: string; name: string }[];
  editing: Message | null;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [text, setText] = useState('');
  useEffect(() => {
    setText(editing?.body ?? '');
  }, [editing]);
  const save = useMutation({
    mutationFn: (body: string) =>
      editing
        ? api.edit(id, editing.id, body)
        : api.send(id, { body, clientKey: clientKey(), mentions: mentionsIn(body, people, me) }),
    onSuccess: () => {
      setText('');
      onDone();
      void client.invalidateQueries({ queryKey: ['chat'] });
    },
  });
  const body = text.trim();
  const go = () => body && save.mutate(body);
  return (
    <form
      className="v2-chat-compose"
      onSubmit={(e) => {
        e.preventDefault();
        if (body) save.mutate(body);
      }}
    >
      {editing ? <p className="v2-sub">{t('chat.editing')}</p> : null}
      {save.isError ? (
        <p className="v2-sub" role="alert">
          {t('chat.failed')}
        </p>
      ) : null}
      <div className="v2-chat-compose-row">
        {editing ? null : <AttachButton id={id} />}
        <Field text={text} typingIn={editing ? null : id} onText={setText} onSend={go} />
        {editing ? <Button onClick={onDone}>{t('chat.cancel')}</Button> : null}
        <Button primary disabled={!body || save.isPending} onClick={() => save.mutate(body)}>
          {editing ? t('chat.save') : t('chat.send')}
        </Button>
      </div>
    </form>
  );
}

function Field({
  text,
  typingIn,
  onText,
  onSend,
}: {
  text: string;
  /** The chat told "typing" while keys are pressed; none while an old message is edited (ADR 0129). */
  typingIn: string | null;
  onText: (v: string) => void;
  onSend: () => void;
}) {
  const { t } = useTranslation();
  const signal = useTypingSignal(typingIn ?? '');
  return (
    <textarea
      className="v2-chat-field"
      rows={1}
      value={text}
      placeholder={t('chat.compose')}
      aria-label={t('chat.compose')}
      maxLength={4000}
      onChange={(e) => {
        onText(e.target.value);
        if (typingIn && e.target.value.trim()) signal();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          onSend();
        }
      }}
    />
  );
}
