// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { PmOccurrenceListReply, ResponseRepairReply } from '@uptimo/shared';
import { en } from '@uptimo/shared/i18n';
import { responseKpis } from './ResponseCards.js';
import { upcomingPm } from './today-reads.js';

const t = (key: string, values: Record<string, unknown> = {}) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{\{(\w+)\}\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : whole,
  );

/** Bhaven's review rows 5 and 10: the upcoming PM count and the two response cards. */
describe('Today’s own reads', () => {
  it('counts the PM dates still to do from today to the end of the notice period', () => {
    const item = (plannedOn: string, state: string) =>
      ({ plannedOn, state }) as PmOccurrenceListReply['items'][number];
    const reply = {
      today: '2026-12-20',
      noticeDays: 15,
      items: [
        item('2026-12-20', 'proposed'),
        item('2027-01-04', 'confirmed'),
        item('2027-01-05', 'proposed'),
        item('2026-12-19', 'proposed'),
        item('2026-12-22', 'done'),
        item('2026-12-23', 'missed'),
      ],
    } as PmOccurrenceListReply;
    expect(upcomingPm(reply)).toEqual({ count: 2, days: 15 });
  });

  it('draws the two averages in minutes, each with how many breakdowns carry it, and a dash when none does', () => {
    const reply: ResponseRepairReply = {
      from: '2026-01-01',
      to: '2026-12-20',
      segments: ['CNC'],
      tickets: 5,
      responseTickets: 5,
      repairTickets: 0,
      avgResponseMin: 22.84,
      avgRepairMin: null,
      byMachine: [],
      byMonth: [],
    };
    const [response, repair] = responseKpis(reply, t);
    expect(response).toMatchObject({
      label: 'Average response time',
      value: '22.8',
      unit: 'min',
      basis: 'From 5 breakdowns with this time recorded',
    });
    expect(repair).toMatchObject({ label: 'Average hands-on repair time', value: '—' });
    expect(repair).not.toHaveProperty('unit');
  });
});
