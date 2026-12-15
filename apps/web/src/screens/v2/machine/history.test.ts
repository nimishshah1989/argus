import type { Ticket } from '@uptimo/shared/replies';
import { describe, expect, it } from 'vitest';
import { historyBlock, peopleBlock, statusOf } from './history.js';

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}(${Object.values(values).join(',')})` : key;

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A ticket with only what the page reads; the rest of the reply is not this test's business. */
const ticket = (over: Partial<Ticket> & { id: string; ref: string }): Ticket =>
  ({
    kind: 'stopped',
    status: 'closed',
    problem: 'Spindle not rotating',
    reportedAt: '2026-11-03T04:00:00.000Z',
    leadPersonId: null,
    closeNote: null,
    figures: null,
    ...over,
  }) as Ticket;

const figures = (downtimeMin: number, perPerson: Record<string, number>) =>
  ({ downtimeMin, perPerson }) as Ticket['figures'];

const names = (id: string | null) =>
  ({ [ID(7)]: 'Person One', [ID(8)]: 'Person Two' })[id ?? ''] ?? null;
const at = { names, timeZone: 'Asia/Kolkata' };

const log = {
  items: [
    ticket({
      id: ID(1),
      ref: 'BD-0001',
      leadPersonId: ID(7),
      figures: figures(30, { [ID(7)]: 20 }),
    }),
    ticket({
      id: ID(2),
      ref: 'BD-0002',
      reportedAt: '2026-11-20T20:00:00.000Z',
      leadPersonId: ID(8),
      closeNote: ' Belt replaced ',
      figures: figures(240, { [ID(7)]: 60, [ID(8)]: 90 }),
    }),
    ticket({ id: ID(3), ref: 'SUP-0003', kind: 'support' }),
    ticket({ id: ID(4), ref: 'BD-0004', status: 'cancelled' }),
    ticket({
      id: ID(5),
      ref: 'BD-0005',
      status: 'working',
      reportedAt: '2026-12-01T04:00:00.000Z',
    }),
  ],
  more: false,
};

describe('the machine page: breakdown history', () => {
  it('lists the breakdowns only: no support job, no cancelled ticket', () => {
    const rows = historyBlock(log, at, t).table!.rows;
    expect(rows.map((row) => row[1]!.text)).toEqual(['BD-0005', 'BD-0002', 'BD-0001']);
  });

  it('prints the day in the plant time zone, and a ticket as the way to it at the desk', () => {
    const row = historyBlock(log, at, t).table!.rows[1]!;
    // 20:00 UTC on the 20th is the 21st in Kolkata
    expect(row[0]!.sort).toBe('2026-11-21');
    expect(row[1]!.href).toBe(`/desk/${ID(2)}`);
    expect(row[3]!.text).toBe('Belt replaced');
    expect(row[4]!.text).toBe('Person Two');
  });

  it('measures by downtime, and a breakdown with no downtime yet says so instead of a zero', () => {
    const table = historyBlock(log, at, t).table!;
    expect(table.meaning).toEqual({ column: 5, worse: 'high', additive: true });
    expect(table.rows[1]![5]!.sort).toBe(240);
    expect(table.rows[0]![5]!.sort).toBe(Number.NEGATIVE_INFINITY);
    expect(table.rows[0]![5]!.text).not.toMatch(/^0/);
  });

  it('says so when nothing is recorded, when it could not be read, and when the page was cut short', () => {
    expect(historyBlock({ items: [], more: false }, at, t)).toMatchObject({
      table: null,
      unavailable: null,
    });
    expect(historyBlock(null, at, t).unavailable).toBe('analytics.machine.historyUnavailable');
    expect(historyBlock({ ...log, more: true }, at, t).capped).toBe(
      'analytics.machine.historyCapped(5)',
    );
  });
});

describe('the machine page: people', () => {
  it('ranks who put in the most time, counting each breakdown a person led or worked on once', () => {
    const rows = peopleBlock(log, names, t).table!.rows;
    expect(rows.map((row) => [row[0]!.text, row[1]!.sort, row[2]!.sort])).toEqual([
      ['Person Two', 1, 90],
      ['Person One', 2, 80],
    ]);
    expect(rows[0]![0]!.chip).toMatchObject({ kind: 'person', id: ID(8) });
  });

  it('leaves out a person the plant no longer lists, and says so when no one is recorded', () => {
    expect(peopleBlock(log, () => null, t).table).toBeNull();
    expect(peopleBlock(null, names, t).table).toBeNull();
  });
});

describe('the machine page: status', () => {
  it('is stopped with the way to the ticket, has jobs open, or has nothing open', () => {
    expect(statusOf([], { ticketId: ID(5), ref: 'BD-0005' }, t)).toEqual({
      text: 'analytics.machine.status.stopped',
      tone: 'loss',
      ticket: { ref: 'BD-0005', href: `/desk/${ID(5)}` },
    });
    expect(statusOf([log.items[2]!], null, t)?.tone).toBe('risk');
    expect(statusOf([], null, t)?.tone).toBe('gain');
    expect(statusOf(null, null, t)).toBeNull();
  });
});
