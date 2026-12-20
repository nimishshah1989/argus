import { describe, expect, it } from 'vitest';
import { responseRepairReplySchema } from '@uptimo/shared';
import {
  daysOf,
  responseRepairReply,
  scopeOf,
} from '../src/modules/analytics/response-repair-route.js';

/** Bhaven's review rows 10 and 19: the response and hands-on repair averages behind Today's two cards. */
describe('response and repair averages', () => {
  const rows = [
    { code: 'VC-1', month: '2026-11', response_min: 10, active_min: 60 },
    { code: 'VC-1', month: '2026-12', response_min: 20, active_min: 0 },
    { code: 'TC-2', month: '2026-12', response_min: null, active_min: 30 },
  ];
  const reply = responseRepairReply(rows, {
    from: '2026-01-01',
    to: '2026-12-20',
    segments: ['CNC'],
  });

  it('averages each time over the breakdowns that carry it, a zero hands-on time counting as not recorded', () => {
    expect(reply).toMatchObject({
      tickets: 3,
      responseTickets: 2,
      repairTickets: 2,
      avgResponseMin: 15,
      avgRepairMin: 45,
    });
    expect(responseRepairReplySchema.safeParse(reply).success).toBe(true);
  });

  it('groups by machine, most breakdowns first, and by month in order', () => {
    expect(reply.byMachine.map((r) => [r.key, r.tickets])).toEqual([
      ['VC-1', 2],
      ['TC-2', 1],
    ]);
    expect(reply.byMonth.map((r) => r.key)).toEqual(['2026-11', '2026-12']);
    expect(reply.byMachine[1]).toMatchObject({ avgResponseMin: null, avgRepairMin: 30 });
  });

  it('says nothing is known rather than zero when no breakdown has a time', () => {
    const none = responseRepairReply([], {
      from: '2026-01-01',
      to: '2026-12-20',
      segments: ['CNC'],
    });
    expect(none).toMatchObject({ tickets: 0, avgResponseMin: null, avgRepairMin: null });
  });

  it('counts CNC unless the plant names its own segments', () => {
    expect(scopeOf(undefined)).toEqual(['CNC']);
    expect(scopeOf([])).toEqual(['CNC']);
    expect(scopeOf(['CNC', 'CONV', 3])).toEqual(['CNC', 'CONV']);
  });

  it('reads this year to today by default, a past year whole, and every year from 2000', () => {
    expect(daysOf(undefined, '2026-12-20')).toEqual({ from: '2026-01-01', to: '2026-12-20' });
    expect(daysOf('2025', '2026-12-20')).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(daysOf('all', '2026-12-20')).toEqual({ from: '2000-01-01', to: '2026-12-20' });
    expect(daysOf('nonsense', '2026-12-20')).toBeNull();
  });
});
