import { describe, expect, it } from 'vitest';
import type { TicketDetail } from '../api.js';
import { closeTimeline } from './closeTimeline.js';

/** BD-0550 on the demo (Bhaven D6), with an admin correction in its log, as every demo sample ticket has. */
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

describe('a corrected ticket keeps the four boxes', () => {
  it('an edit in the log (the demo seed moves the report time) does not drop the timeline', () => {
    const edited = bd0550([{ ...event('edit', '20:19:00'), changes: [] }] as never);
    const timeline = closeTimeline(edited, FINISH);
    expect(timeline.adds).toBe(true);
    expect(timeline.figures).toMatchObject({ responseMin: 1, downtimeMin: 12 });
    expect(timeline.parts.workingMin + timeline.parts.pausedMin + timeline.parts.pickupMin).toBe(
      timeline.figures.repairMin,
    );
  });

  it('minutes set by hand still show the domain figures', () => {
    const overridden = bd0550();
    (overridden.ticket as { figures: unknown }).figures = { overridden: ['handsOnOverrideMin'] };
    const timeline = closeTimeline(overridden, FINISH);
    expect(timeline.adds).toBe(false);
    expect(timeline.why).toBe('overridden');
  });

  it('says why when the machine ran again, and has no reason to give when the boxes show', () => {
    const ran = closeTimeline(bd0550([event('running', '20:19:30')]), FINISH);
    expect(ran.why).toBe('running');
    expect(closeTimeline(bd0550(), FINISH).why).toBeNull();
  });
});
