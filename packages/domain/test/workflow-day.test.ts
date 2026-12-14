import { describe, expect, it } from 'vitest';
import {
  crewTickets,
  pauseWindows,
  personDay,
  type DayBlock,
  type FlowEvent,
  type FlowStretch,
} from '../src/workflow/index.js';

/**
 * A person's day (ADR 0110). The plant is in Asia/Kolkata (UTC+5:30, no clock change), so plant midnight of
 * 10 Dec 2026 is 2026-12-09T18:30:00Z and a time written `ist('09:00')` is that clock time on the 10th.
 */
const ZONE = 'Asia/Kolkata';
const DATE = '2026-12-10';
const END_OF_DAY = '2026-12-11T00:00:00+05:30';
const ist = (clock: string, date = DATE): string =>
  new Date(`${date}T${clock}:00+05:30`).toISOString();

function stretch(
  ticketId: string,
  from: string,
  to: string | null,
  extra: Partial<FlowStretch> = {},
): FlowStretch {
  return {
    personId: 'p1',
    ticketId,
    role: 'lead',
    startedAt: from,
    endedAt: to,
    endReason: to === null ? null : 'close',
    ...extra,
  };
}

const day = (
  stretches: FlowStretch[],
  events: FlowEvent[] = [],
  now = END_OF_DAY,
  crew?: ReadonlySet<string>,
) => personDay({ personId: 'p1', date: DATE, timeZone: ZONE, now, stretches, events, crew });

const length = (blocks: readonly DayBlock[]): number =>
  blocks.reduce((total, block) => total + (block.to - block.from), 0);

/** The blocks cover the day end to end: each starts where the one before stopped. */
function expectNoOverlapNoHole(blocks: readonly DayBlock[], minutes: number): void {
  expect(blocks[0]!.from).toBe(0);
  expect(blocks.at(-1)!.to).toBe(minutes);
  for (let i = 1; i < blocks.length; i++) expect(blocks[i]!.from).toBe(blocks[i - 1]!.to);
  for (const block of blocks) expect(block.to).toBeGreaterThan(block.from);
}

describe("a person's day, midnight to midnight", () => {
  it('builds a day from overlapping stretches that adds up to exactly 1,440 minutes with no overlap', () => {
    const one = day([
      stretch('t1', ist('09:00'), ist('11:00')),
      // started while t1 was still running: the two overlap from 10:30 to 11:00
      stretch('t2', ist('10:30'), ist('12:00')),
      // wholly inside t2
      stretch('t3', ist('11:15'), ist('11:45')),
      // began the evening before and ran past midnight into this day
      stretch('t0', ist('22:00', '2026-12-09'), ist('01:00')),
      // begins tonight and runs past midnight into tomorrow
      stretch('t4', ist('23:30'), ist('02:00', '2026-12-11')),
    ]);
    expect(one.minutes).toBe(1440);
    expect(length(one.blocks)).toBe(1440);
    expectNoOverlapNoHole(one.blocks, 1440);
    const t = one.totals;
    expect(t.workedMin + t.longMin + t.pausedMin + t.nothingMin + t.aheadMin).toBe(1440);
    // 00:00-01:00, 09:00-12:00, 23:30-24:00: the overlapped minutes are counted once
    expect(t.workedMin).toBe(60 + 180 + 30);
    expect(t.overlapMin).toBe(30 + 30);
    expect(t.nothingMin).toBe(1440 - 270);
    expect(t.tickets).toBe(5);
    expect(one.span).toEqual({ from: 0, to: 1440 });
  });

  it('gives overlapped minutes to the stretch that started later', () => {
    const one = day([
      stretch('t1', ist('09:00'), ist('11:00')),
      stretch('t2', ist('10:30'), ist('12:00')),
    ]);
    const work = one.blocks.filter((b) => b.kind === 'work');
    expect(work.map((b) => [b.ticketId, b.from, b.to])).toEqual([
      ['t1', 540, 630],
      ['t2', 630, 720],
    ]);
  });

  it('keeps a gap as a gap: nothing logged is never filled in or called work', () => {
    const one = day([
      stretch('t1', ist('08:00'), ist('09:00')),
      stretch('t2', ist('14:00'), ist('15:00')),
    ]);
    expect(one.blocks.map((b) => [b.kind, b.from, b.to])).toEqual([
      ['nothing', 0, 480],
      ['work', 480, 540],
      ['nothing', 540, 840],
      ['work', 840, 900],
      ['nothing', 900, 1440],
    ]);
    expect(one.totals.nothingMin).toBe(1320);
  });

  it('is one whole gap on a day with no work logged', () => {
    const one = day([]);
    expect(one.blocks).toEqual([
      { kind: 'nothing', from: 0, to: 1440, ticketId: null, reason: null, running: false },
    ]);
    expect(one.span).toBeNull();
    expect(one.totals.tickets).toBe(0);
  });

  it('shows a paused job with its reason until it is resumed, and never over other work', () => {
    const events: FlowEvent[] = [
      { ticketId: 't1', type: 'pause', at: ist('10:00'), reason: 'spare' },
      { ticketId: 't1', type: 'resume', at: ist('13:00'), reason: null },
    ];
    const one = day(
      [
        stretch('t1', ist('09:00'), ist('10:00'), { endReason: 'pause' }),
        stretch('t2', ist('11:00'), ist('12:00')),
        stretch('t1', ist('13:00'), ist('14:00')),
      ],
      events,
    );
    expect(
      one.blocks.filter((b) => b.kind !== 'nothing').map((b) => [b.kind, b.from, b.to]),
    ).toEqual([
      ['work', 540, 600],
      ['paused', 600, 660],
      ['work', 660, 720],
      ['paused', 720, 780],
      ['work', 780, 840],
    ]);
    expect(one.blocks.find((b) => b.kind === 'paused')).toMatchObject({
      ticketId: 't1',
      reason: 'spare',
    });
    expect(one.totals.pausedMin).toBe(120);
    expect(length(one.blocks)).toBe(1440);
  });

  it('shows the part of a stretch beyond four hours apart, because it may never have been stopped', () => {
    const one = day([stretch('t1', ist('08:00'), ist('17:00'))]);
    expect(one.totals.workedMin).toBe(240);
    expect(one.totals.longMin).toBe(300);
    expect(
      one.blocks.filter((b) => b.kind !== 'nothing').map((b) => [b.kind, b.from, b.to]),
    ).toEqual([
      ['work', 480, 720],
      ['long', 720, 1020],
    ]);
  });

  it('runs an open stretch to now and leaves the rest of today as not happened yet', () => {
    const one = day([stretch('t1', ist('09:00'), null)], [], ist('10:15'));
    expect(one.blocks.map((b) => [b.kind, b.from, b.to, b.running])).toEqual([
      ['nothing', 0, 540, false],
      ['work', 540, 615, true],
      ['ahead', 615, 1440, false],
    ]);
    expect(one.totals.aheadMin).toBe(825);
    expect(length(one.blocks)).toBe(1440);
  });

  it('is all "not happened yet" for a day that has not begun', () => {
    const one = day([], [], ist('08:00', '2026-12-09'));
    expect(one.totals.aheadMin).toBe(1440);
  });

  it("reads only this person's stretches, and counts crew jobs from everyone's", () => {
    const all = [
      stretch('t1', ist('09:00'), ist('10:00')),
      stretch('t2', ist('10:00'), ist('11:00')),
      stretch('t1', ist('09:30'), ist('10:30'), { personId: 'p2', role: 'support' }),
    ];
    const one = day(all, [], END_OF_DAY, crewTickets(all));
    expect(one.totals.workedMin).toBe(120);
    expect(one.totals.tickets).toBe(2);
    expect(one.totals.crewTickets).toBe(1);
  });

  it('is 1,380 minutes on a day the clocks go forward, and still has no hole', () => {
    const one = personDay({
      personId: 'p1',
      date: '2026-03-29',
      timeZone: 'Europe/London',
      now: '2026-04-01T00:00:00Z',
      stretches: [stretch('t1', '2026-03-29T08:00:00Z', '2026-03-29T09:00:00Z')],
      events: [],
    });
    expect(one.minutes).toBe(1380);
    expect(length(one.blocks)).toBe(1380);
    expectNoOverlapNoHole(one.blocks, 1380);
  });
});

describe('pause windows', () => {
  it('closes a pause at the next resume, close or cancel and leaves the last one open', () => {
    const windows = pauseWindows([
      { ticketId: 't1', type: 'pause', at: ist('10:00'), reason: 'spare' },
      { ticketId: 't1', type: 'transfer', at: ist('10:30'), reason: null },
      { ticketId: 't1', type: 'resume', at: ist('11:00'), reason: null },
      { ticketId: 't1', type: 'pause', at: ist('12:00'), reason: 'vendor' },
    ]);
    expect(windows.get('t1')).toEqual([
      { from: Date.parse(ist('10:00')), to: Date.parse(ist('11:00')), reason: 'spare' },
      { from: Date.parse(ist('12:00')), to: null, reason: 'vendor' },
    ]);
  });

  it.each(['close', 'cancel'] as const)('ends an open pause when the job gets a %s', (type) => {
    const windows = pauseWindows([
      { ticketId: 't1', type: 'pause', at: ist('10:00'), reason: 'spare' },
      { ticketId: 't1', type, at: ist('10:45'), reason: null },
    ]);
    expect(windows.get('t1')).toEqual([
      { from: Date.parse(ist('10:00')), to: Date.parse(ist('10:45')), reason: 'spare' },
    ]);
  });
});
