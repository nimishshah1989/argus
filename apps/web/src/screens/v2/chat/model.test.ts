import { describe, expect, it } from 'vitest';
import type { Message, ThreadSummary } from '@uptimo/shared';
import {
  assignable,
  mentionsIn,
  mentionPool,
  namedAsk,
  ticketChip,
  stillYours,
  tickOf,
  unreadTotal,
  visibleThreads,
  withMentions,
} from './model.js';

const ME = 'a0000000-0000-0000-0000-000000000001';
const YOU = 'a0000000-0000-0000-0000-000000000002';
const thread = (over: Partial<ThreadSummary>): ThreadSummary => ({
  id: YOU,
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
const message = (over: Partial<Message>): Message => ({
  id: YOU,
  seq: 1,
  kind: 'text',
  authorPersonId: ME,
  authorName: 'Test Admin',
  body: 'hello',
  edited: false,
  deleted: false,
  mentions: [],
  createdAt: '2026-12-15T06:00:00Z',
  readBy: 0,
  deliveredTo: 0,
  recipients: 2,
  files: [],
  event: null,
  eventPersonId: null,
  ...over,
});

describe('the chat list', () => {
  const threads = [
    thread({ id: '1', title: 'Press shop', unread: 2, lastBody: 'pump noisy' }),
    thread({ id: '2', kind: 'direct', title: 'Test Fitter' }),
    thread({ id: '3', kind: 'machine', title: 'CNC-01', workId: ME }),
  ];
  it('filters by unread, rooms and people, and searches title and last line', () => {
    expect(visibleThreads(threads, 'unread', '').map((t) => t.id)).toEqual(['1']);
    expect(visibleThreads(threads, 'direct', '').map((t) => t.id)).toEqual(['2']);
    // ADR 0156: ticket and machine chats under "Work".
    expect(visibleThreads(threads, 'work', '').map((t) => t.id)).toEqual(['3']);
    expect(visibleThreads(threads, 'all', 'PUMP').map((t) => t.id)).toEqual(['1']);
    expect(unreadTotal(threads)).toBe(2);
  });
});

describe('ticks', () => {
  it('are sent, delivered to all, read by some or read by all of the other members', () => {
    expect(tickOf({ readBy: 0, deliveredTo: 0, recipients: 2 })).toBe('sent');
    expect(tickOf({ readBy: 0, deliveredTo: 1, recipients: 2 })).toBe('sent');
    expect(tickOf({ readBy: 0, deliveredTo: 2, recipients: 2 })).toBe('delivered');
    expect(tickOf({ readBy: 1, deliveredTo: 2, recipients: 2 })).toBe('some');
    expect(tickOf({ readBy: 2, deliveredTo: 2, recipients: 2 })).toBe('all');
    expect(tickOf({ readBy: 0, deliveredTo: 0, recipients: 0 })).toBe('sent');
  });
});

describe('own messages', () => {
  it('stay editable for 15 minutes, never someone else’s or a withdrawn one', () => {
    const m = message({});
    expect(stillYours(m, ME, new Date('2026-12-15T06:15:00Z'))).toBe(true);
    expect(stillYours(m, ME, new Date('2026-12-15T06:15:01Z'))).toBe(false);
    expect(stillYours(m, YOU, new Date('2026-12-15T06:01:00Z'))).toBe(false);
    expect(stillYours({ ...m, deleted: true }, ME, new Date('2026-12-15T06:01:00Z'))).toBe(false);
  });
});

describe('mentions', () => {
  const members = [
    { personId: ME, name: 'Test Admin' },
    { personId: YOU, name: 'Test Fitter' },
  ];
  it('names the members written as @Name, never the writer', () => {
    expect(mentionsIn('@test fitter and @Test Admin look', members, ME)).toEqual([YOU]);
    expect(mentionsIn('no one', members, ME)).toEqual([]);
  });
  it('splits a body so the @Name parts can be marked', () => {
    expect(withMentions('hi @Test Fitter, look', ['Test Fitter'])).toEqual([
      { text: 'hi ', at: false },
      { text: '@Test Fitter', at: true },
      { text: ', look', at: false },
    ]);
    expect(withMentions('plain', [])).toEqual([{ text: 'plain', at: false }]);
  });
});

describe('ticketChip (ADR 0160)', () => {
  const head = (over: Partial<NonNullable<ThreadSummary['ticket']>>) => ({
    kind: 'stopped' as const,
    status: 'open' as const,
    running: false,
    onIt: [] as string[],
    assignedTo: null,
    ...over,
  });
  it('gives a ticket chat the Desk chip, and closed or cancelled once over', () => {
    expect(ticketChip(null)).toBeNull();
    expect(ticketChip(head({}))).toBe('stopped');
    expect(ticketChip(head({ running: true }))).toBe('running');
    expect(ticketChip(head({ kind: 'support' }))).toBe('support');
    expect(ticketChip(head({ status: 'working' }))).toBe('in_progress');
    expect(ticketChip(head({ status: 'waiting' }))).toBe('waiting');
    expect(ticketChip(head({ status: 'closed' }))).toBe('closed');
    expect(ticketChip(head({ kind: 'general' }))).toBeNull();
  });
});

describe('@name on a ticket chat (ADR 0161)', () => {
  const live = {
    kind: 'stopped' as const,
    status: 'working' as const,
    running: false,
    onIt: [] as string[],
    assignedTo: null as string | null,
  };
  const named = message({ authorPersonId: YOU, mentions: [ME] });
  it('offers the named person Take on an open ticket and Join on a live one', () => {
    expect(namedAsk({ ...live, status: 'open' }, named, ME)).toBe('take');
    expect(namedAsk(live, named, ME)).toBe('join');
    expect(namedAsk({ ...live, status: 'waiting' }, named, ME)).toBe('join');
  });
  it('offers nothing to others, on their own words, once on it, or after the end', () => {
    expect(namedAsk(live, named, YOU)).toBeNull();
    expect(namedAsk(live, { ...named, authorPersonId: ME }, ME)).toBeNull();
    expect(namedAsk({ ...live, onIt: [ME] }, named, ME)).toBeNull();
    expect(namedAsk({ ...live, status: 'closed' }, named, ME)).toBeNull();
    expect(namedAsk(null, named, ME)).toBeNull();
    expect(namedAsk(live, { ...named, deleted: true }, ME)).toBeNull();
  });
  it('lets a work chat name anyone at the plant, members first, nobody twice', () => {
    const pool = mentionPool(
      [{ personId: ME, name: 'Test Admin' }],
      [
        { id: ME, name: 'Test Admin' },
        { id: YOU, name: 'Test Tech' },
      ],
    );
    expect(pool.map((p) => p.personId)).toEqual([ME, YOU]);
  });
});

describe('a supervisor asks someone to take the ticket (ADR 0162)', () => {
  const OTHER = 'a0000000-0000-0000-0000-000000000003';
  const open = {
    kind: 'stopped' as const,
    status: 'open' as const,
    running: false,
    onIt: [] as string[],
    assignedTo: null as string | null,
  };
  const named = message({ authorPersonId: ME, mentions: [YOU, OTHER] });
  it('offers each person named, but not the reader, those on it, or the one already asked', () => {
    expect(assignable(open, named, ME, true)).toEqual([YOU, OTHER]);
    expect(assignable({ ...open, onIt: [YOU] }, named, ME, true)).toEqual([OTHER]);
    expect(assignable({ ...open, assignedTo: OTHER }, named, ME, true)).toEqual([YOU]);
    expect(assignable(open, message({ mentions: [ME] }), ME, true)).toEqual([]);
  });
  it('offers nothing to someone who may not assign, or once the ticket is over', () => {
    expect(assignable(open, named, ME, false)).toEqual([]);
    expect(assignable({ ...open, status: 'closed' }, named, ME, true)).toEqual([]);
    expect(assignable(null, named, ME, true)).toEqual([]);
  });
});
