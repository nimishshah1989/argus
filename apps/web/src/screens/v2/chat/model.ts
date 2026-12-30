import { searchMatches, searchNeedle } from '@uptimo/domain/search';
import { MESSAGE_EDIT_MINUTES, type Message, type ThreadSummary } from '@uptimo/shared';
import { plantZone } from '../../../offline/cache.js';

/** The list's filter chips. */
export type ChatFilter = 'all' | 'unread' | 'room' | 'direct' | 'work';
export const FILTERS: readonly ChatFilter[] = ['all', 'unread', 'room', 'direct', 'work'];
/** Ticket and machine chats (ADR 0156). */
export const isWork = (t: Pick<ThreadSummary, 'kind'>): boolean =>
  t.kind === 'ticket' || t.kind === 'machine';

/** The chats the filter and the search leave, in the server's order (newest activity first). */
export function visibleThreads(
  threads: readonly ThreadSummary[],
  filter: ChatFilter,
  query: string,
): ThreadSummary[] {
  const needle = searchNeedle(query);
  return threads.filter((t) => {
    if (filter === 'unread' && t.unread === 0) return false;
    if ((filter === 'room' || filter === 'direct') && t.kind !== filter) return false;
    if (filter === 'work' && !isWork(t)) return false;
    return searchMatches(needle, [t.title, t.lastBody]);
  });
}

export const unreadTotal = (threads: readonly ThreadSummary[]): number =>
  threads.reduce((sum, t) => sum + t.unread, 0);
export const unreadChats = (threads: readonly ThreadSummary[]): number =>
  threads.filter((t) => t.unread > 0).length;

/** A ticket's chat and its unread count, for the chat mark on a Desk ticket row. */
export type TicketChat = { threadId: string; unread: number };

/** Each ticket that has a chat, by ticket id: the Desk marks its row and opens that chat on a tap. */
export function ticketChats(threads: readonly ThreadSummary[]): ReadonlyMap<string, TicketChat> {
  const byTicket = new Map<string, TicketChat>();
  for (const t of threads) {
    if (t.kind === 'ticket' && t.workId)
      byTicket.set(t.workId, { threadId: t.id, unread: t.unread });
  }
  return byTicket;
}

/** The ticks of your own message: sent, delivered to every other phone, read by some, or read by all (ADR 0128). */
export type Tick = 'sent' | 'delivered' | 'some' | 'all';
export function tickOf(m: Pick<Message, 'readBy' | 'deliveredTo' | 'recipients'>): Tick {
  if (m.recipients > 0 && m.readBy >= m.recipients) return 'all';
  if (m.readBy > 0) return 'some';
  return m.recipients > 0 && m.deliveredTo >= m.recipients ? 'delivered' : 'sent';
}

/** Whether the author may still edit or withdraw (the server decides again on every write). */
export function stillYours(m: Message, me: string | null, now: Date): boolean {
  if (m.kind !== 'text' || m.deleted || m.authorPersonId !== me) return false;
  return now.getTime() - Date.parse(m.createdAt) <= MESSAGE_EDIT_MINUTES * 60_000;
}

/** The people a message mentions: every member whose "@Name" appears in it, the reader left out. */
export function mentionsIn(
  body: string,
  members: readonly { personId: string; name: string }[],
  me: string | null,
): string[] {
  const text = body.toLowerCase();
  return members
    .filter((m) => m.personId !== me && text.includes(`@${m.name.toLowerCase()}`))
    .map((m) => m.personId)
    .slice(0, 20);
}

/** Splits a message into plain text and the "@Name" parts of the people it mentions, for highlighting. */
export function withMentions(
  body: string,
  names: readonly string[],
): { text: string; at: boolean }[] {
  const wanted = [...names].filter((n) => n.length > 0).sort((a, b) => b.length - a.length);
  if (wanted.length === 0) return [{ text: body, at: false }];
  const escaped = wanted.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(`(@(?:${escaped.join('|')}))`, 'gi');
  // split with one capture group: the even parts are plain text, the odd parts the mentions
  return body
    .split(pattern)
    .map((text, i) => ({ text, at: i % 2 === 1 }))
    .filter((part) => part.text !== '');
}

/** A time for the list and the messages: the clock today, else the short date, both as the plant reads them. */
export function whenLabel(
  iso: string | null,
  now: Date,
  locale = 'en-IN',
  timeZone: string | undefined = plantZone(),
): string {
  if (!iso) return '';
  const d = new Date(iso);
  const day = (at: Date) => at.toLocaleDateString('en-CA', { timeZone });
  return day(d) === day(now)
    ? d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone })
    : d.toLocaleDateString(locale, { day: '2-digit', month: 'short', timeZone });
}

/** A key made on the phone, so a message sent twice from a weak signal is stored once. */
export const clientKey = (): string =>
  `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** The ticket's status chip on a ticket chat (ADR 0160): the same chips as the Desk, plus closed and cancelled. */
export type TicketChip =
  'stopped' | 'running' | 'support' | 'in_progress' | 'waiting' | 'closed' | 'cancelled';
export function ticketChip(ticket: ThreadSummary['ticket']): TicketChip | null {
  if (!ticket) return null;
  if (ticket.status === 'closed' || ticket.status === 'cancelled') return ticket.status;
  if (ticket.status === 'waiting') return 'waiting';
  if (ticket.status === 'working') return 'in_progress';
  if (ticket.kind === 'support') return 'support';
  if (ticket.kind === 'stopped') return ticket.running ? 'running' : 'stopped';
  return null;
}

/**
 * What a ticket chat offers the person a message names (ADR 0161): take an open ticket, join a live one, or nothing
 * (not a ticket chat, not named, their own message, already on it, or the ticket is over). The ticket's own rules
 * still decide on the tap; this only hides a button that could not work.
 */
export function namedAsk(
  ticket: ThreadSummary['ticket'],
  m: Pick<Message, 'kind' | 'mentions' | 'authorPersonId' | 'deleted'>,
  me: string | null,
): 'take' | 'join' | null {
  if (!ticket || !me || m.kind !== 'text' || m.deleted) return null;
  if (m.authorPersonId === me || !m.mentions.includes(me) || ticket.onIt.includes(me)) return null;
  if (ticket.status === 'open') return 'take';
  if (ticket.status === 'working' || ticket.status === 'waiting') return 'join';
  return null;
}

/** Who a ticket or machine chat can name: its members, then everyone else at the plant (ADR 0161). */
export function mentionPool(
  members: readonly { personId: string; name: string }[],
  plant: readonly { id: string; name: string }[],
): { personId: string; name: string }[] {
  const seen = new Set(members.map((m) => m.personId));
  return [
    ...members,
    ...plant.filter((p) => !seen.has(p.id)).map((p) => ({ personId: p.id, name: p.name })),
  ];
}

/**
 * Who a supervisor or above may ask, in one tap, to take the ticket (ADR 0162): the people a message names, except
 * the reader, those already on it and the one already asked. Only while the ticket is not over.
 */
export function assignable(
  ticket: ThreadSummary['ticket'],
  m: Pick<Message, 'kind' | 'mentions' | 'deleted'>,
  me: string | null,
  mayAssign: boolean,
): string[] {
  if (!ticket || !mayAssign || m.kind !== 'text' || m.deleted) return [];
  if (!['open', 'working', 'waiting'].includes(ticket.status)) return [];
  return m.mentions.filter((p) => p !== me && !ticket.onIt.includes(p) && p !== ticket.assignedTo);
}

/**
 * Whether a message in a machine's chat can become a ticket for that machine (ADR 0163): words someone wrote, not
 * withdrawn, read by someone who may raise.
 */
export function raisable(
  kind: ThreadSummary['kind'],
  m: Pick<Message, 'kind' | 'body' | 'deleted'>,
  mayRaise: boolean,
): boolean {
  return kind === 'machine' && mayRaise && m.kind === 'text' && !m.deleted && !!m.body?.trim();
}

/** Where a raised ticket's chat opens: the floor's Chat tab on the floor, the Desk's on the Desk (ADR 0347), else Chat. */
export function chatHref(pathname: string, threadId: string): string {
  const base = pathname.startsWith('/floor')
    ? '/floor/chat'
    : pathname.startsWith('/desk')
      ? '/desk/chat'
      : '/chat';
  return `${base}?chat=${threadId}`;
}
