import { shareText } from '@uptimo/shared';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import type { TicketDetail } from '../../../api.js';
import { peopleOf } from './adapter-history.js';
import { shareStoryOf } from './adapter-share.js';

// Bug sweep 22 Dec: the WhatsApp message the ticket page sends names a clock left running, as the page's own row does.
const t = ((key: string, values?: Record<string, string | number>) =>
  values ? `${key}(${Object.values(values).join(',')})` : key) as unknown as TFunction;

describe('the WhatsApp message from the ticket page', () => {
  it('carries the clock note for the person whose one stretch ran over 12 h', () => {
    const detail = {
      ticket: {
        id: 'x',
        ref: 'BD-3',
        kind: 'stopped',
        status: 'closed',
        problem: 'Spindle alarm',
        reportedAt: '2026-12-21T09:00:00.000Z',
        leadPersonId: 'p1',
        machineSnapshot: { code: 'VC-01' },
        figures: { perPerson: { p1: 1580, p2: 30 } },
      },
      people: [{ personId: 'p2', role: 'support', leftAt: null }],
      events: [],
      tasks: [],
      report: null,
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
    const c = { t, names: { p1: 'Reyansh G', p2: 'Zubin K' }, now: '2026-12-22T12:00:00.000Z' };
    const story = shareStoryOf(c as never, detail, peopleOf(c as never, detail));
    expect(story.people?.map((p) => p.ranOn)).toEqual([true, false]);
    const text = shareText(detail.ticket as never, { timeZone: 'UTC', story }, 'full');
    expect(text).toContain(
      'Who worked: Reyansh G (Lead) 1 d 2 h, includes a clock left running over 12 h; Zubin K (Support) 30 min',
    );
  });
});
