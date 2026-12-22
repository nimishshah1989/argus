import { describe, expect, it } from 'vitest';
import type { TicketDetail } from '../api.js';
import { closeTimeline, firstStartAt, shareMinutes } from './closeTimeline.js';

/** BD-0550 on the demo, 22 Dec 2026 (Bhaven's note D6), times to the millisecond as stored. */
const ist = (time: string) => new Date(`2026-12-22T${time}+05:30`);

function event(type: string, time: string) {
  return {
    seq: 1,
    type,
    at: ist(time).toISOString(),
    text: null,
    reason: null,
    actingPersonId: null,
    loginId: null,
    isVendor: false,
    changes: null,
  };
}

function bd0550(extra: ReturnType<typeof event>[] = [], kind = 'stopped'): TicketDetail {
  const lead = (from: string, to: string | null) => ({
    personId: 'p1',
    role: 'lead',
    startedAt: ist(from).toISOString(),
    endedAt: to ? ist(to).toISOString() : null,
  });
  return {
    ticket: {
      kind,
      reportedAt: ist('20:08:56.524').toISOString(),
      kindUpgradedAt: null,
      selfStarted: false,
      figures: null,
    },
    events: [
      event('down', '20:08:56.524'),
      event('start', '20:09:41.544'),
      event('transfer', '20:12:05.302'),
      event('pickup', '20:14:04.399'),
      event('pause', '20:16:44.985'),
      event('resume', '20:17:45.828'),
      event('join', '20:18:52.595'),
      event('leave', '20:20:38.522'),
      ...extra,
    ],
    intervals: [
      lead('20:09:41.544', '20:12:05.302'),
      lead('20:14:04.399', '20:16:44.985'),
      lead('20:17:45.828', null),
    ],
    people: [],
    report: null,
  } as unknown as TicketDetail;
}

/** The close screen Bhaven photographed opened at 8:21 PM. */
const FINISH = ist('20:21:20');

describe('shareMinutes', () => {
  it('rounds the stretches together so they add up to the rounded whole', () => {
    const minutes = [0.75, 2.4, 1.98, 2.67, 1.01, 3.6].map((m) => m * 60_000);
    const shares = shareMinutes(minutes);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(Math.round(12.41));
    expect(shares).toEqual([1, 2, 2, 3, 1, 3]);
  });
});

describe('closeTimeline', () => {
  it('lays BD-0550 out from the report to the finish, joins and leaves left out', () => {
    const timeline = closeTimeline(bd0550(), FINISH);
    expect(timeline.steps.map((step) => step.type)).toEqual([
      'down',
      'start',
      'transfer',
      'pickup',
      'pause',
      'resume',
      'finish',
    ]);
    expect(timeline.steps.map((step) => step.state)).toEqual([
      'response',
      'working',
      'pickup',
      'working',
      'paused',
      'working',
      null,
    ]);
  });

  it('gives figures that add up: downtime is response plus repair', () => {
    const { figures, parts, adds } = closeTimeline(bd0550(), FINISH);
    expect(adds).toBe(true);
    expect(figures.downtimeMin).toBe(12);
    expect((figures.responseMin ?? 0) + figures.repairMin).toBe(figures.downtimeMin);
    expect(parts.workingMin + parts.pausedMin + parts.pickupMin).toBe(figures.repairMin);
    expect(parts.pausedMin).toBe(1);
    expect(parts.pickupMin).toBe(2);
  });

  it('leaves the stretch after the machine ran again out of downtime, and falls back to the domain figures', () => {
    const timeline = closeTimeline(bd0550([event('running', '20:19:00')]), FINISH);
    expect(timeline.adds).toBe(false);
    expect(timeline.steps.find((step) => step.type === 'running')?.running).toBe(true);
    expect(timeline.figures.downtimeMin).toBe(10);
  });

  it('does not claim the sum on a support ticket', () => {
    const timeline = closeTimeline(bd0550([], 'support'), FINISH);
    expect(timeline.adds).toBe(false);
    expect(timeline.figures.downtimeMin).toBe(0);
  });
});

describe('firstStartAt', () => {
  it('is the first start, not the pickup after a transfer', () => {
    expect(firstStartAt(bd0550().events)).toBe(ist('20:09:41.544').toISOString());
  });

  it('is null before anyone starts', () => {
    expect(firstStartAt([event('down', '20:08:56')])).toBeNull();
  });
});
