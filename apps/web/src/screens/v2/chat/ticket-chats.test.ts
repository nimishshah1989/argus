import { describe, expect, it } from 'vitest';
import type { ThreadSummary } from '@uptimo/shared';
import { ticketChats } from './model.js';

const thread = (over: Partial<ThreadSummary>): ThreadSummary => ({
  id: 'c0000000-0000-0000-0000-000000000001',
  kind: 'room',
  title: 'Press shop',
  unread: 0,
  muted: false,
  announce: false,
  workId: null,
  ticket: null,
  lastBody: null,
  lastAt: null,
  ...over,
});

describe('ticketChats', () => {
  it('maps each ticket chat to its ticket, leaving rooms, direct and machine chats out', () => {
    const map = ticketChats([
      thread({}),
      thread({ id: 'c2', kind: 'direct' }),
      thread({ id: 'c3', kind: 'machine', workId: 'm1', unread: 4 }),
      thread({ id: 'c4', kind: 'ticket', workId: 't1', unread: 2 }),
      thread({ id: 'c5', kind: 'ticket', workId: 't2' }),
    ]);
    expect([...map.entries()]).toEqual([
      ['t1', { threadId: 'c4', unread: 2 }],
      ['t2', { threadId: 'c5', unread: 0 }],
    ]);
  });
});
