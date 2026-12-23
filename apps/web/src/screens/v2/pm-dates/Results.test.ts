// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { PmFiguresReply } from '@uptimo/shared';
import '../../../i18n/index.js';
import { ResultsBody } from './Results.js';

const M = '00000000-0000-4000-8000-000000000001';
const T = '00000000-0000-4000-8000-000000000009';
const REPLY: PmFiguresReply = {
  from: '2025-12-22',
  to: '2026-12-21',
  today: '2026-12-21',
  onTime: {
    onTime: 8,
    early: 1,
    late: 0,
    missed: 1,
    pastTolerance: 0,
    open: 3,
    cancelled: 0,
    pct: 80,
  },
  overdue: [
    {
      id: M,
      machineId: M,
      machineCode: 'VMC-01',
      cell: 'Cell 2',
      plannedOn: '2026-12-01',
      daysOverdue: 20,
      toleranceDays: 7,
      state: 'locked',
      stage: 'locked',
      pastTolerance: true,
      inProgress: false,
    },
  ],
  missed: [],
  breakdownsAfter: {
    windowDays: 14,
    done: 9,
    judged: 8,
    followed: 1,
    sharePct: 13,
    breakdowns: 1,
    machines: [],
    rows: [
      {
        occurrenceId: M,
        machineId: M,
        machineCode: 'TC-07',
        cell: null,
        doneOn: '2026-06-01',
        windowOver: true,
        breakdowns: [{ ticketId: T, ref: 'BD-0042', reportedOn: '2026-06-03', days: 2 }],
      },
    ],
  },
};

const html = (search: string) =>
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(
        MemoryRouter,
        { initialEntries: [`/analytics/pm-dates${search}`] },
        createElement(ResultsBody, { reply: REPLY, canOpen: () => true, onOpen: () => undefined }),
      ),
    ),
  );

describe('PM results on the PM dates page', () => {
  it('shows the three figures and opens on the overdue list', () => {
    const page = html('');
    // one PM compliance figure on the page (at the top); this section counts the missed dates instead
    expect(page).not.toContain('PM on time');
    expect(page).toContain('Missed PM');
    expect(page).toContain('Overdue PM');
    expect(page).toContain('Breakdowns after PM');
    expect(page).toContain('VMC-01');
    expect(page).toContain('Past its window');
  });
  it('lists the breakdowns that followed a PM, each opening its ticket', () => {
    const page = html('?result=after');
    expect(page).toContain('TC-07');
    expect(page).toContain(`href="/desk/${T}"`);
    expect(page).toContain('2 days after');
  });
});
