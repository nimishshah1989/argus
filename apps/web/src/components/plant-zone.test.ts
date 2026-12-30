// @vitest-environment node
// The device sits in New York while the plant is in India: every printed time must be the plant's (30 Dec).
process.env.TZ = 'America/New_York';

import { afterEach, describe, expect, it } from 'vitest';
import type { Config } from '../api.js';
import { clock } from '../faces/floor/use-floor.js';
import { forgetCachedReads, plantZone, saveConfig } from '../offline/cache.js';
import { whenLabel } from '../screens/v2/chat/model.js';
import { clock as sosClock } from '../screens/v2/emergency/model.js';
import { ticketFacts } from '../screens/v2/floor/adapter.js';
import { FLOOR_OPERATOR, floorTicket } from '../screens/v2/floor/fixture.js';
import { realT } from '../screens/v2/printed-page/test-support.js';
import { formatDateTime, formatTime } from './format.js';

const INDIA = 'Asia/Kolkata';
/** Reported at 10:11 India time, which is 04:41 UTC and 23:41 the day before in New York. */
const REPORTED = '2026-12-30T04:41:00.000Z';

afterEach(() => forgetCachedReads());

describe('times print on the plant clock, not the device clock', () => {
  it('runs with the device in another zone', () => {
    expect(new Date(REPORTED).getHours()).toBe(23);
  });

  it('the floor ticket card says "Reported 10:11", not the device time', () => {
    const data = { ...FLOOR_OPERATOR, config: { ...FLOOR_OPERATOR.config, timeZone: INDIA } };
    const ticket = floorTicket({ id: 't1', machineId: 'm4', reportedAt: REPORTED });
    expect(ticketFacts(data, ticket, realT).reported).toContain('10:11');
    expect(ticketFacts(data, ticket, realT).reported).not.toContain('23:41');
  });

  it('a time printed without a zone uses the plant zone this login last read', () => {
    expect(plantZone()).toBeUndefined();
    saveConfig({ timeZone: INDIA } as Config);
    expect(plantZone()).toBe(INDIA);
    expect(clock(REPORTED)).toBe('10:11');
    expect(formatTime(REPORTED)).toBe('10:11');
    expect(formatDateTime(REPORTED)).toBe('30 Dec, 10:11');
    expect(sosClock(REPORTED)).toBe('10:11:00');
  });

  it('a new sign-in forgets the last plant zone', () => {
    saveConfig({ timeZone: INDIA } as Config);
    forgetCachedReads();
    expect(plantZone()).toBeUndefined();
  });

  it('chat calls a message "today" by the plant calendar', () => {
    const now = new Date('2026-12-30T06:00:00.000Z'); // 11:30 in India, 01:00 in New York, both on 30 Dec
    expect(whenLabel(REPORTED, now, 'en-IN', INDIA)).toBe('10:11');
    // 23:30 on 29 Dec in India; read at 00:30 on 30 Dec in India, which is still 29 Dec in New York
    const lateLastNight = '2026-12-29T18:00:00.000Z';
    const justAfterMidnight = new Date('2026-12-29T19:00:00.000Z');
    expect(whenLabel(lateLastNight, justAfterMidnight, 'en-IN', INDIA)).toBe('29 Dec');
    expect(whenLabel(lateLastNight, new Date('2026-12-29T18:20:00.000Z'), 'en-IN', INDIA)).toBe(
      '23:30',
    );
  });
});
