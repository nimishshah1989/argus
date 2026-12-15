import { describe, expect, it } from 'vitest';
import type { SearchReply } from '@uptimo/shared';
import { searchHits } from './hits.js';

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}(${Object.values(values).join(',')})` : key;

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const reply: SearchReply = {
  q: '32',
  scopes: { machines: true, tickets: true, people: true },
  machines: [
    {
      id: ID(1),
      code: 'VC-32',
      make: 'BFW',
      model: 'Gaurav',
      category: 'VMC',
      cell: 'Cell 4',
      status: 'active',
      openTickets: 1,
      breakdowns: 12,
    },
    {
      id: ID(2),
      code: 'VC-320',
      make: null,
      model: null,
      category: 'VMC',
      cell: null,
      status: 'scrapped',
      openTickets: 0,
      breakdowns: 0,
    },
  ],
  tickets: [
    {
      id: ID(3),
      ref: 'BD-0032',
      kind: 'stopped',
      status: 'open',
      problem: 'Spindle not rotating',
      machineCode: 'VC-32',
      reportedAt: '2026-12-01T06:00:00.000Z',
    },
  ],
  people: [{ id: ID(4), name: 'Asha Fitter', title: 'Fitter', team: 'maintenance' }],
};

describe('what the header search lists', () => {
  it('lists machines, then tickets, then people, each under its heading', () => {
    const hits = searchHits(reply, 'head', t);
    expect(hits.map((h) => [h.group, h.text])).toEqual([
      ['ashell.search.machines', 'VC-32'],
      ['ashell.search.machines', 'VC-320'],
      ['ashell.search.tickets', 'BD-0032'],
      ['ashell.search.people', 'Asha Fitter'],
    ]);
  });

  it('sends each to its one page: the machine page, the ticket at the desk, the person', () => {
    const [machine, , ticket, person] = searchHits(reply, 'head', t);
    expect(machine!.to).toBe(`/analytics/machines/${ID(1)}`);
    expect(ticket!.to).toBe(`/desk/${ID(3)}`);
    expect(person!.to).toContain(`person:${ID(4)}`);
  });

  it('prints a machine as a line of the register, with what is open on it only when something is', () => {
    const [first, scrapped] = searchHits(reply, 'head', t);
    expect(first!.hint).toBe(
      'BFW Gaurav · Cell 4 · ashell.search.breakdowns(12) · ashell.search.openNow(1)',
    );
    expect(scrapped!.hint).toBe(
      'ashell.search.machine.scrapped · VMC · ashell.search.breakdowns(0)',
    );
  });

  it('prints a ticket with its machine, its status and its problem', () => {
    expect(searchHits(reply, 'head', t)[2]!.hint).toBe(
      'VC-32 · status.floor.booked · Spindle not rotating',
    );
  });

  it('lists a technician the machines and the tickets: both open at the desk, a person is an analysis page', () => {
    const texts = searchHits(reply, 'technician', t).map((h) => h.text);
    expect(texts).toHaveLength(3);
    expect(texts[2]).toBe('BD-0032');
  });

  it('lists an operator nothing it cannot open', () => {
    expect(searchHits(reply, 'operator', t)).toEqual([]);
  });
});
