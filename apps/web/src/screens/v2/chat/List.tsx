import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ThreadSummary } from '@uptimo/shared';
import { initialsOf } from '../../../ui/v2/entity-chip.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { StatusPill } from '../../../ui/v2/status-pill.js';
import { FILTERS, ticketChip, visibleThreads, whenLabel, type ChatFilter } from './model.js';

const TICKET_GROUP = 'ticket' as const;

function Row({
  t: thread,
  openId,
  typing: typingIn,
  onOpen,
}: {
  t: ThreadSummary;
  openId: string | null;
  typing: ReadonlySet<string>;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const open = thread.id === openId;
  const typing = typingIn.has(thread.id);
  const chip = ticketChip(thread.ticket);
  const last = typing ? t('chat.typing.short') : (thread.lastBody ?? t('chat.empty'));
  return (
    <li>
      <button
        type="button"
        className="v2-chat-row"
        data-open={open || undefined}
        data-unread={thread.unread > 0 || undefined}
        onClick={() => onOpen(thread.id)}
      >
        <span
          className="v2-avatar v2-chat-face"
          data-kind={thread.kind}
          data-initials={initialsOf(thread.title)}
          aria-hidden="true"
        />
        <span className="v2-chat-row-body">
          <span className="v2-chat-row-line">
            <span className="v2-chat-name">{thread.title}</span>
            {chip ? <StatusPill group={TICKET_GROUP} id={chip} /> : null}
            <span className="v2-chat-time">{whenLabel(thread.lastAt, new Date())}</span>
          </span>
          <span className="v2-chat-row-line">
            <span className="v2-chat-last" data-typing={typing || undefined}>
              {thread.muted ? `${t('chat.muted')} · ` : ''}
              {thread.announce ? `${t('chat.announce')} · ` : ''}
              {last}
            </span>
            {thread.unread > 0 ? <span className="v2-chat-count">{thread.unread}</span> : null}
          </span>
        </span>
      </button>
    </li>
  );
}

/** The chats: a search, the filter chips and one row per chat with its unread count. */
export function ChatList({
  threads,
  openId,
  typing,
  onOpen,
  aside,
}: {
  threads: readonly ThreadSummary[];
  openId: string | null;
  /** The chats someone is typing in now (ADR 0129). */
  typing: ReadonlySet<string>;
  onOpen: (id: string) => void;
  aside: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [query, setQuery] = useState('');
  const shown = visibleThreads(threads, filter, query);
  const unread = threads.filter((th) => th.unread > 0).length;
  const label: Record<ChatFilter, string> = {
    all: t('chat.filter.all'),
    unread: unread > 0 ? t('chat.filter.unread', { count: unread }) : t('chat.filter.unreadNone'),
    room: t('chat.filter.rooms'),
    direct: t('chat.filter.people'),
    work: t('chat.filter.work'),
  };
  return (
    <Panel title={t('chat.title')} aside={aside} flush>
      <div className="v2-chat-tools">
        <input
          className="v2-chat-field"
          type="search"
          value={query}
          placeholder={t('chat.search')}
          aria-label={t('chat.search')}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Segmented
          label={t('chat.title')}
          options={FILTERS.map((key) => ({ key, label: label[key] }))}
          value={filter}
          onChange={setFilter}
        />
      </div>
      {shown.length === 0 ? (
        <p className="v2-sub v2-chat-pad">
          {threads.length === 0 ? t('chat.none') : t('chat.noneMatch')}
        </p>
      ) : (
        <ul className="v2-chat-rows">
          {shown.map((th) => (
            <Row key={th.id} t={th} openId={openId} typing={typing} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
