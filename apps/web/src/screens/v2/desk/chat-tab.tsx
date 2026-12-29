/* eslint-disable i18next/no-literal-string -- routes, ids and class names only; every visible word goes through t() */
import { createContext, useContext, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { getMe } from '../../../api.js';
import { mayOpenDesk } from '../../../roles.js';
import { Icon } from '../../../ui/v2/icons.js';
import * as chat from '../chat/api.js';
import { ticketChats, unreadTotal, type TicketChat } from '../chat/model.js';

/**
 * Chat inside the Desk (Nimish, 29 Dec, ADR 0347): the Desk's Chat tab shows the same chats as the Chat page, so a
 * technician never leaves the Desk to talk, and a ticket row with unread messages opens that ticket's chat here.
 */
export const DESK_CHAT_PATH = '/desk/chat';

/** The chat list is read again every 15 seconds, as the Chat page reads it without its live stream (ADR 0128). */
const CHAT_POLL_MS = 15_000;

/** The chats, shared with the Chat page's own list (same key, same read). */
function useThreads(enabled: boolean) {
  return useQuery({
    queryKey: chat.THREADS_KEY,
    queryFn: chat.getThreads,
    enabled,
    staleTime: CHAT_POLL_MS,
    refetchInterval: CHAT_POLL_MS,
  });
}

/** Unread messages across every chat: the Chat tab's badge. */
export function useChatUnread(enabled: boolean): number | undefined {
  const threads = useThreads(enabled).data?.threads;
  return threads ? unreadTotal(threads) : undefined;
}

const TicketChats = createContext<ReadonlyMap<string, TicketChat>>(new Map());

/** Gives the Desk's ticket rows each ticket's chat; outside it (a test, a gallery frame) rows show no chat mark. */
export function TicketChatsProvider({ children }: { children: ReactNode }) {
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const threads = useThreads(role !== undefined && mayOpenDesk(role)).data?.threads;
  return (
    <TicketChats.Provider value={threads ? ticketChats(threads) : new Map()}>
      {children}
    </TicketChats.Provider>
  );
}

/** A ticket row's chat mark: "2 new", only while its chat has unread messages; a tap opens that chat in the Desk. */
export function TicketChatLink({ ticketId }: { ticketId: string }): ReactNode {
  const { t } = useTranslation();
  const found = useContext(TicketChats).get(ticketId);
  if (!found || found.unread === 0) return null;
  return (
    <Link
      to={`${DESK_CHAT_PATH}?chat=${found.threadId}`}
      className="v2-pill v2-pill-decide v2-desk-rowchat"
      aria-label={t('deskApp.rowChat.label', { count: found.unread })}
    >
      <Icon name="inbox" size={14} />
      {t('deskApp.rowChat', { count: found.unread })}
    </Link>
  );
}
