import { describe, expect, it } from 'vitest';
import type { TicketEvent } from '../api.js';
import { followUpDownMin, taskDownMin, taskStart } from './taskClock.js';

const event = (type: string, at: string, machineStopped?: boolean | null): TicketEvent => ({
  seq: 1,
  type,
  at,
  text: null,
  reason: null,
  actingPersonId: null,
  loginId: null,
  isVendor: false,
  changes: null,
  ...(machineStopped === undefined ? {} : { machineStopped }),
});

describe('a follow-up task timed by the clock (Bhaven D10)', () => {
  it('counts start to finish, pauses inside, when the machine was stopped', () => {
    const start = taskStart([
      event('start', '2026-12-22T15:00:00.000Z', true),
      event('pause', '2026-12-22T15:10:00.000Z'),
      event('resume', '2026-12-22T15:20:00.000Z'),
    ]);
    expect(taskDownMin(start, new Date('2026-12-22T15:42:20.000Z'))).toBe(42);
  });

  it('adds no downtime when the machine kept running, and none is guessed for an old task', () => {
    const running = taskStart([event('start', '2026-12-22T15:00:00.000Z', false)]);
    expect(taskDownMin(running, new Date('2026-12-22T16:00:00.000Z'))).toBe(0);
    const old = taskStart([event('start', '2026-12-22T15:00:00.000Z', null)]);
    expect(taskDownMin(old, new Date('2026-12-22T16:00:00.000Z'))).toBeNull();
    expect(taskDownMin(null, new Date())).toBeNull();
  });

  it('caps at a day, like the server', () => {
    const start = taskStart([event('start', '2026-12-20T15:00:00.000Z', true)]);
    expect(taskDownMin(start, new Date('2026-12-22T15:00:00.000Z'))).toBe(1440);
  });

  it('sums the done tasks on the parent, and says nothing when no task has minutes', () => {
    expect(followUpDownMin([{ taskDownMin: 15 }, { taskDownMin: null }, { taskDownMin: 0 }])).toBe(
      15,
    );
    expect(followUpDownMin([{ taskDownMin: null }])).toBeNull();
    expect(followUpDownMin([])).toBeNull();
  });
});
