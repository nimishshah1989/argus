import { describe, expect, it } from 'vitest';
import type { TicketDetail } from '../api.js';
import { shownFigures } from './shownFigures.js';

const ist = (time: string) => new Date(`2026-12-22T${time}+05:30`).toISOString();
const event = (type: string, time: string) => ({ type, at: ist(time), isVendor: false });

/** Bhaven's D6 case: reported 8:00:40 PM, started 8:01:20, closed 8:12:50; stored Response 1, Repair 12, Downtime 12. */
function detail(channel: string, overridden: string[] = []): TicketDetail {
  return {
    ticket: {
      kind: 'stopped',
      raisedChannel: channel,
      reportedAt: ist('20:00:40'),
      closedAt: ist('20:12:50'),
      kindUpgradedAt: null,
      selfStarted: false,
      figures: {
        responseMin: overridden.length ? 5 : 1,
        activeMin: 12,
        waitMin: 0,
        vendorMin: 0,
        handoverWaitMin: 0,
        downAccMin: 0,
        downtimeMin: 12,
        followMin: null,
        repairMin: 12,
        perPerson: { p1: 12 },
        overridden,
      },
    },
    events: [event('start', '20:01:20'), event('close', '20:12:50')],
    intervals: [],
  } as unknown as TicketDetail;
}

const NOW = new Date(ist('21:00:00'));

describe('shownFigures', () => {
  it('reads a breakdown off the clock face, so the figures add up: 1 + 11 = 12', () => {
    const shown = shownFigures(detail('floor'), NOW);
    expect([shown?.responseMin, shown?.repairMin, shown?.downtimeMin]).toEqual([1, 11, 12]);
    expect(shown?.perPerson).toEqual({ p1: 12 });
  });

  it('keeps a figure set by hand', () => {
    expect(shownFigures(detail('floor', ['responseMin']), NOW)?.responseMin).toBe(5);
  });

  it('keeps the stored minutes of imported history', () => {
    expect(shownFigures(detail('import'), NOW)?.repairMin).toBe(12);
  });
});
