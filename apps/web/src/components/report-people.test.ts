import { describe, expect, it } from 'vitest';
import type { Config, Ticket, TicketDetail } from '../api.js';
import { doerPeople, initialReportValues, withWorker, workerOf } from './reportFields.js';

/** ADR 0298: Done By and Supported By name only the repair teams, and Done By never starts blank when someone worked. */
const person = (id: string, team: string, active = true) => ({
  id,
  name: id,
  team,
  title: null,
  active,
});

describe('who a repair is credited to (ADR 0298)', () => {
  it('lists maintenance and vendor people only, never production or switched-off people', () => {
    const list = [
      person('tech', 'maintenance'),
      person('vendor', 'vendor'),
      person('operator', 'production'),
      person('board', 'production'),
      person('gone', 'maintenance', false),
    ];
    expect(doerPeople(list).map((p) => p.id)).toEqual(['tech', 'vendor']);
  });

  it('starts Done By with the lead, else the closer who worked it, else whoever worked most', () => {
    const detail = (personIds: string[], perPerson: Record<string, number>) =>
      ({
        intervals: personIds.map((personId) => ({ personId })),
        ticket: { figures: { perPerson } },
      }) as unknown as Pick<TicketDetail, 'intervals' | 'ticket'>;
    expect(workerOf(detail(['me'], { me: 5 }), 'me')).toBe('me');
    expect(workerOf(detail(['a', 'b'], { a: 5, b: 30 }), 'me')).toBe('b');
    expect(workerOf(detail([], {}), 'me')).toBeUndefined();

    const config = { shifts: [], timeZone: 'UTC', lists: {} } as unknown as Config;
    const ticket = { problem: 'x', leadPersonId: null, figures: null } as unknown as Ticket;
    expect(withWorker(initialReportValues(ticket, config), 'me').doneBy).toEqual(['me', '', '']);
    const led = { ...ticket, leadPersonId: 'lead' } as Ticket;
    expect(withWorker(initialReportValues(led, config), 'me').doneBy[0]).toBe('lead');
  });
});
