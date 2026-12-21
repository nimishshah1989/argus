import { describe, expect, it } from 'vitest';
import type { Ticket } from '../../../api.js';
import { recentOf } from './last-time.js';
import { LAST_COUNT } from './LastTenPage.js';
import { lastTenPath } from './parts/LastTimeCard.js';

const ticket = (over: Partial<Ticket>): Ticket =>
  ({
    id: 'now',
    ref: 'T-99',
    problem: 'Spindle alarm',
    kind: 'stopped',
    status: 'closed',
    machineId: 'm1',
    reportedAt: '2026-12-20T09:00:00Z',
    ...over,
  }) as Ticket;

/** Bhaven's review row 77: "View last 10 breakdowns" from the Last time card. */
describe('the machine’s last 10 breakdowns', () => {
  const current = ticket({ status: 'open' });
  const day = (d: number) => `2026-11-${String(d).padStart(2, '0')}T09:00:00Z`;
  const earlier = Array.from({ length: 14 }, (_, i) =>
    ticket({ id: `e${i + 1}`, reportedAt: day(i + 1) }),
  );

  it('lists the 10 newest closed breakdowns on the machine before this one, newest first', () => {
    const others = [
      ticket({ id: 'later', reportedAt: '2026-12-21T09:00:00Z' }),
      ticket({ id: 'open', status: 'working', reportedAt: day(20) }),
      ticket({ id: 'pm', kind: 'general', reportedAt: day(21) }),
      ticket({ id: 'elsewhere', machineId: 'm2', reportedAt: day(22) }),
    ];
    const list = recentOf(current, [...earlier, ...others], LAST_COUNT);
    expect(LAST_COUNT).toBe(10);
    expect(list.map((t) => t.id)).toEqual([
      'e14',
      'e13',
      'e12',
      'e11',
      'e10',
      'e9',
      'e8',
      'e7',
      'e6',
      'e5',
    ]);
  });

  it('opens as its own page under the ticket', () => {
    expect(lastTenPath('a b')).toBe('/desk/a%20b/last');
  });
});
