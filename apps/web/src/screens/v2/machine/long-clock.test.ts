import type { Ticket } from '@uptimo/shared/replies';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import type { TicketDetail } from '../../../api.js';
import { peopleOf } from '../ticket/adapter-history.js';
import { peopleBlock } from './history.js';

// Bug sweep 22 Dec (demo re-check): a technician left a work clock running overnight, and the machine page showed
// "1 d 2 h" of hands-on time as if it were real work. The stored minutes stay as they are; the page says so beside them.

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}(${Object.values(values).join(',')})` : key;
const names = (id: string | null) => ({ p1: 'Reyansh G', p2: 'Zubin K' })[id ?? ''] ?? null;

const ticket = (id: string, perPerson: Record<string, number>): Ticket =>
  ({
    id,
    ref: id,
    kind: 'stopped',
    status: 'closed',
    problem: 'Spindle alarm',
    reportedAt: '2026-12-21T09:00:00.000Z',
    leadPersonId: null,
    closeNote: null,
    figures: { downtimeMin: 30, perPerson },
  }) as unknown as Ticket;

describe('a work clock left running', () => {
  it('the machine page says so beside a time with over 12 h on one breakdown', () => {
    const log = {
      items: [ticket('BD-1', { p1: 1580 }), ticket('BD-2', { p1: 40, p2: 90 })],
      more: false,
    };
    const rows = peopleBlock(log, names, t).table!.rows.map((row) => row.map((cell) => cell.text));
    expect(rows).toEqual([
      ['Reyansh G', '2', 'workClock.leftRunning(1 d 3 h)'],
      ['Zubin K', '1', '1 h 30 min'],
    ]);
  });

  it('keeps a long day of real work in short stretches as plain time', () => {
    const log = { items: [ticket('BD-1', { p2: 700 })], more: false };
    expect(peopleBlock(log, names, t).table!.rows[0]![2]!.text).toBe('11 h 40 min');
  });

  it('the ticket page says so on the person whose one stretch ran over 12 h', () => {
    const detail = {
      ticket: { ...ticket('BD-3', { p1: 1580, p2: 30 }), leadPersonId: 'p1' },
      people: [{ personId: 'p2', role: 'support', leftAt: null }],
      events: [],
      intervals: [
        {
          personId: 'p1',
          startedAt: '2026-12-21T09:25:00.000Z',
          endedAt: '2026-12-22T11:45:00.000Z',
        },
        {
          personId: 'p2',
          startedAt: '2026-12-22T10:00:00.000Z',
          endedAt: '2026-12-22T10:30:00.000Z',
        },
      ],
    } as unknown as TicketDetail;
    const c = {
      t: t as unknown as TFunction,
      names: { p1: 'Reyansh G', p2: 'Zubin K' },
      now: '2026-12-22T12:00:00.000Z',
    };
    expect(peopleOf(c, detail).map((line) => line.value)).toEqual([
      'workClock.leftRunning(1 d 2 h)',
      '30 min',
    ]);
  });
});
