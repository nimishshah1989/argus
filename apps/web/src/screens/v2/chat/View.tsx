import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { getBrand, getMe } from '../../../api.js';
import { mayOpenDesk } from '../../../roles.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { About } from './About.js';
import * as api from './api.js';
import { Conversation } from './Conversation.js';
import { ChatList } from './List.js';
import { useChatStream } from './live.js';
import { typingIn, type Typing } from './presence.js';
import { unreadChats, unreadTotal } from './model.js';
import { Start } from './Start.js';
import './chat.css';

/** The chat list is read again every 15 seconds without the live stream, every 60 with it (ADR 0128). */
const LIST_MS = 15_000;
const LIST_LIVE_MS = 60_000;

/** S71 Chat (ADR 0126): the chats, the open conversation and, for a room, who is in it. */
export function ChatView() {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const { live, typing } = useChatStream();
  const list = useQuery({
    queryKey: api.THREADS_KEY,
    queryFn: api.getThreads,
    refetchInterval: live ? LIST_LIVE_MS : LIST_MS,
  });
  // `?chat=<id>` opens that chat (a ticket raised from a message lands in its chat, ADR 0163).
  const [search] = useSearchParams();
  const asked = search.get('chat');
  const [openId, setOpenId] = useState<string | null>(asked);
  useEffect(() => {
    if (asked) setOpenId(asked);
  }, [asked]);
  if (list.isPending) return <Skeleton blocks={3} />;
  if (list.isError) return <ErrorState onRetry={() => void list.refetch()} />;
  const { threads, canCreateRoom } = list.data;
  const total = unreadTotal(threads);
  const personId = me?.actingPersonId || null;
  return (
    <div className="v2-chat" data-open={openId ? true : undefined}>
      <p className="v2-chat-summary">
        <strong>
          {total > 0
            ? t('chat.summary', { count: total, chats: unreadChats(threads) })
            : t('chat.summary.none')}
        </strong>{' '}
        · <span className="v2-sub">{t('chat.summary.sub')}</span>
      </p>
      <div className="v2-chat-grid">
        <div className="v2-chat-col-list">
          <ChatList
            threads={threads}
            openId={openId}
            typing={new Set(Object.keys(typing))}
            onOpen={setOpenId}
            aside={<Start canCreateRoom={canCreateRoom} onOpen={setOpenId} />}
          />
        </div>
        <div className="v2-chat-col-talk">
          <Talk openId={openId} live={live} typing={typing} onBack={() => setOpenId(null)} />
        </div>
        <div className="v2-chat-col-about">
          {openId ? <About id={openId} me={personId} /> : null}
        </div>
      </div>
    </div>
  );
}

/** The open chat, with who is typing in it and who is online (ADR 0129); a hint when none is open. */
export function Talk({
  openId,
  live,
  typing,
  onBack,
  title,
}: {
  openId: string | null;
  live: boolean;
  typing: Typing;
  onBack?: () => void;
  title?: string;
}) {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const online = useQuery({
    queryKey: api.ONLINE_KEY,
    queryFn: api.getOnline,
    enabled: live,
    refetchInterval: LIST_LIVE_MS,
  });
  if (!openId) return <p className="v2-sub v2-chat-pad">{t('chat.pick')}</p>;
  return (
    <Conversation
      id={openId}
      me={me?.actingPersonId || null}
      isAdmin={me?.role === 'admin'}
      live={live}
      typing={typingIn(typing, openId)}
      online={live ? (online.data?.people ?? []) : []}
      onBack={onBack}
      title={title}
    />
  );
}

/** `/chat`: the page in the v2 shell, Chat marked on the rail; a Desk login goes to the Desk's Chat tab (ADR 0347). */
export function ChatRoute() {
  const { t } = useTranslation();
  const { search } = useLocation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  if (role !== undefined && mayOpenDesk(role))
    return <Navigate to={`/desk/chat${search}`} replace />;
  const nav = useNav('today', role).map((item) => ({ ...item, current: item.id === 'chat' }));
  return (
    <WhoContext.Provider
      value={{ role, company: brand || t('analytics.title'), section: undefined }}
    >
      <EntityShell nav={nav} title={t('chat.title')}>
        <ChatView />
      </EntityShell>
    </WhoContext.Provider>
  );
}
