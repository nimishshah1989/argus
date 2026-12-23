// @vitest-environment node
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { PmHandover, PmRequest, PmUpcomingReply } from '@uptimo/shared';
import '../../../i18n/index.js';
import { waitingIn } from '../ticket/parts/PmRequests.js';
import { UpcomingView } from './UpcomingPm.js';
import { cellsOf, dueWords, inCell, splitUpcoming, type UpcomingPm } from './upcoming-model.js';

/** ADR 0316 (Bhaven's PM11): production's list of the coming PMs. Made-up machines and people. */
const TODAY = '2026-12-23';
const pm = (over: Partial<UpcomingPm> = {}): UpcomingPm => ({
  ...{ id: 'o1', machineId: 'm1', machineCode: 'TC-1', cell: 'Cell 2', planTitle: 'Quarterly PM' },
  ...{ plannedOn: '2026-12-26', doneOn: null, stage: 'confirmed', canAsk: true },
  ...{ handover: null, requests: [] },
  ...over,
});
const request = (over: Partial<PmRequest> = {}): PmRequest => ({
  ...{ id: 'r1', text: 'Check the coolant leak', by: 'Operator One' },
  ...{ at: '2026-12-23T06:00:00.000Z', answer: null, canAnswer: false },
  ...over,
});
const answer = { text: 'Hose changed', by: 'Tech One', at: '2026-12-23T07:00:00.000Z' };
const back = (over: Partial<PmHandover> = {}): PmHandover => ({
  ...{ ticketId: 't1', waitsFor: 'production', taken: null, canTake: true },
  ...over,
});
const draw = (over: Partial<PmUpcomingReply>, shared = false) =>
  renderToStaticMarkup(
    h(
      QueryClientProvider,
      { client: new QueryClient() },
      h(
        MemoryRouter,
        null,
        h(UpcomingView, {
          reply: { today: TODAY, days: 30, cell: null, items: [pm()], ...over },
          timeZone: 'Asia/Kolkata',
          shared,
        }),
      ),
    ),
  );

describe('upcoming PM rules', () => {
  it('puts the machines to take back and the PM under way first, and the finished ones newest first', () => {
    const { take, ahead, ended } = splitUpcoming([
      pm({ id: 'late', plannedOn: '2026-12-20' }),
      pm({ id: 'old', stage: 'done', plannedOn: '2026-12-22', doneOn: '2026-12-15' }),
      pm({ id: 'next' }),
      pm({ id: 'now', stage: 'in_progress' }),
      pm({ id: 'back', stage: 'done', doneOn: TODAY, handover: back() }),
      pm({ id: 'new', stage: 'missed', plannedOn: '2026-12-21' }),
    ]);
    expect(ahead.map((item) => item.id)).toEqual(['now', 'late', 'next']);
    expect(take.map((item) => item.id)).toEqual(['back']);
    expect(ended.map((item) => item.id)).toEqual(['new', 'old']);
  });

  it('names each cell once, "Cell 2" before "Cell 10", and keeps a PM without a cell in "All cells"', () => {
    const items = [pm({ cell: 'Cell 10' }), pm(), pm({ cell: null }), pm()];
    expect(cellsOf(items)).toEqual(['Cell 2', 'Cell 10']);
    expect(inCell(items, '')).toHaveLength(4);
    expect(inCell(items, 'Cell 2')).toHaveLength(2);
  });

  it.each([
    [{ plannedOn: TODAY }, 'today', TODAY, 0],
    [{ plannedOn: '2026-12-24' }, 'tomorrow', '2026-12-24', 1],
    [{ plannedOn: '2027-01-02' }, 'in', '2027-01-02', 10],
    [{ plannedOn: '2026-12-20' }, 'late', '2026-12-20', -3],
    [{ stage: 'done', doneOn: '2026-12-22' }, 'done', '2026-12-22', 3],
    [{ stage: 'missed', plannedOn: '2026-12-20' }, 'ended', '2026-12-20', -3],
  ] as const)('says when the PM is: %o', (over, key, day, n) => {
    expect(dueWords(pm(over), TODAY)).toEqual({ key: `pmreq.due.${key}`, day, n });
  });

  it('counts the requests with no answer', () => {
    expect(waitingIn(null)).toBe(0);
    expect(waitingIn(pm({ requests: [request(), request({ id: 'r2', answer })] }))).toBe(1);
  });
});

describe('the Upcoming PM list', () => {
  it('shows the machine, its day the way the plant writes it, and the button to ask', () => {
    const html = draw({});
    expect(html).toContain('TC-1');
    expect(html).toContain('Cell 2 · Sat, 26 Dec, in 3 days');
    expect(html).toContain('Write a request');
    expect(html).toContain('Write what maintenance should also look at');
  });

  it('words the stage as the PM flow board does', () => {
    const words = (over: Partial<UpcomingPm>) => draw({ items: [pm(over)] });
    expect(words({ stage: 'notified' })).toContain('Waiting for production');
    expect(words({ stage: 'confirmed' })).toContain('Approved');
    expect(words({ stage: 'in_progress', jobStatus: 'open' })).toContain('Scheduled');
    expect(words({ stage: 'in_progress', jobStatus: 'working' })).toContain('Being worked');
  });

  it('a login that cannot ask gets no button and is not told to write', () => {
    const html = draw({ items: [pm({ canAsk: false })] });
    expect(html).not.toContain('Write a request');
    expect(html).not.toContain('Write what maintenance');
  });

  it('shows a request as waiting, and its answer with who gave it', () => {
    const open = draw({ items: [pm({ requests: [request()] })] });
    expect(open).toContain('Check the coolant leak');
    expect(open).toContain('Not answered yet');
    const done = draw({
      items: [pm({ stage: 'done', doneOn: TODAY, canAsk: false, requests: [request({ answer })] })],
    });
    expect(done).toContain('Finished');
    expect(done).toContain('Hose changed');
    expect(done).toContain('Tech One');
    expect(done).not.toContain('Not answered');
  });

  it('offers production the signature that takes the machine back, once maintenance has signed', () => {
    const done = (handover: PmHandover, shared = false) =>
      draw({ items: [pm({ stage: 'done', doneOn: TODAY, canAsk: false, handover })] }, shared);
    expect(done(back())).toContain('Ready to take back');
    expect(done(back())).toMatch(/<button[^>]*>Take the machine back/);
    expect(done(back({ waitsFor: 'maintenance', canTake: false }))).toContain(
      'Waiting for maintenance to sign the report',
    );
    const phone = done(back({ canTake: false }), true);
    expect(phone).toContain('Sign in with your own login to take it back.');
    expect(phone).not.toContain('<button');
    expect(done(back({ canTake: false }))).toContain('Waiting for production to take it back');
    const taken = { by: 'Operator One', at: '2026-12-23T08:00:00.000Z' };
    expect(done(back({ waitsFor: null, canTake: false, taken }))).toContain(
      'Taken back by Operator One, 23 Dec, 13:30',
    );
  });

  it('offers a cell to choose only to a login without its own', () => {
    const items = [pm(), pm({ id: 'o2', cell: 'Cell 10' })];
    expect(draw({ items })).toContain('All cells');
    expect(draw({ items, cell: 'Cell 2' })).not.toContain('All cells');
  });

  it('shows ten and says how many more there are', () => {
    const html = draw({ items: Array.from({ length: 13 }, (_, i) => pm({ id: `o${i}` })) });
    expect(html.match(/TC-1/g)).toHaveLength(10);
    expect(html).toContain('3');
  });
});
