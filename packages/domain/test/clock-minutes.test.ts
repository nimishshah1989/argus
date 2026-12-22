import { describe, expect, it } from 'vitest';
import { CLOCK_MINUTES_FROM, clockMinutes, countsOnClock, figures } from '../src/figures.js';
import type { FigureInput, TicketEvent } from '../src/types.js';

const t = (iso: string) => new Date(iso);
const event = (type: TicketEvent['type'], at: string): TicketEvent => ({ type, at: t(at) });

/** Bhaven's 22 Dec note D6: reported 10:00:40, started 10:01:20, closed 10:12:50. */
const d6: FigureInput = {
  reportedAt: t('2026-12-22T10:00:40Z'),
  kind: 'stopped',
  selfStarted: false,
  events: [event('start', '2026-12-22T10:01:20Z'), event('close', '2026-12-22T10:12:50Z')],
  segments: [],
  now: t('2026-12-22T10:12:50Z'),
  closedAt: t('2026-12-22T10:12:50Z'),
};

describe('figures on the clock face (D6)', () => {
  it('rounding each figure alone does not add up: Response 1 + Repair 12 is not Downtime 12', () => {
    const stored = figures(d6, { clock: false });
    expect([stored.responseMin, stored.repairMin, stored.downtimeMin]).toEqual([1, 12, 12]);
  });

  it('read at the clock minute, Response + Repair = Downtime and each matches the clock times shown', () => {
    const shown = figures(d6, { clock: true });
    expect([shown.responseMin, shown.repairMin, shown.downtimeMin]).toEqual([1, 11, 12]);
    expect((shown.responseMin ?? 0) + shown.repairMin).toBe(shown.downtimeMin);
  });

  it('pauses and cancelled time are counted the same way', () => {
    const input: FigureInput = {
      ...d6,
      events: [
        event('start', '2026-12-22T10:01:20Z'),
        event('pause', '2026-12-22T10:03:50Z'),
        event('resume', '2026-12-22T10:06:10Z'),
        event('close', '2026-12-22T10:12:50Z'),
      ],
    };
    expect(figures(input, { clock: true }).waitMin).toBe(3);
    expect(figures(input, { clock: false }).waitMin).toBe(2);
  });

  it('clockMinutes is the difference of the two whole minutes, never below zero', () => {
    expect(clockMinutes(t('2026-12-22T10:00:59Z'), t('2026-12-22T10:01:00Z'))).toBe(1);
    expect(clockMinutes(t('2026-12-22T10:00:00Z'), t('2026-12-22T10:00:59Z'))).toBe(0);
    expect(clockMinutes(t('2026-12-22T10:05:00Z'), t('2026-12-22T10:01:00Z'))).toBe(0);
  });
});

describe('which tickets count on the clock face', () => {
  const at = (iso: string) => ({ now: t(iso), closedAt: t(iso) });
  it('a ticket closed before CLOCK_MINUTES_FROM keeps the old rounding by default', () => {
    expect(countsOnClock(at('2026-12-22T10:12:50Z'))).toBe(false);
    expect(figures(d6).repairMin).toBe(12);
  });

  it('a ticket closed from CLOCK_MINUTES_FROM on stores the clock minutes', () => {
    const day = 86_400_000;
    const shift =
      Math.ceil((CLOCK_MINUTES_FROM.getTime() - d6.reportedAt.getTime()) / day) * day + day;
    const move = (date: Date) => new Date(date.getTime() + shift);
    const later: FigureInput = {
      ...d6,
      reportedAt: move(d6.reportedAt),
      events: d6.events.map((e) => ({ ...e, at: move(e.at) })),
      now: move(d6.now),
      closedAt: move(d6.closedAt as Date),
    };
    expect(countsOnClock(later)).toBe(true);
    const f = figures(later);
    expect([f.responseMin, f.repairMin, f.downtimeMin]).toEqual([1, 11, 12]);
  });
});
