import { describe, expect, it } from 'vitest';
import { momentOf } from './moment.js';

/** "Reported 13:19" on a weeks-old complaint read as today's (Cosmos My complaints, 1 Jan 2027). */
describe('momentOf', () => {
  const INDIA = 'Asia/Kolkata';
  const now = '2027-01-01T08:30:00Z'; // 14:00 in India

  it('shows the clock time alone for today on the plant clock', () => {
    expect(momentOf('2027-01-01T07:49:00Z', now, INDIA)).toBe('13:19');
    // 00:10 on 1 Jan in India is 18:40 UTC on 31 Dec: still today at the plant
    expect(momentOf('2026-12-31T18:40:00Z', now, INDIA)).toBe('00:10');
  });

  it('adds the date for another day, with the year when the year differs', () => {
    expect(momentOf('2026-12-31T17:50:00Z', now, INDIA)).toBe('31 Dec 2026, 23:20');
    expect(momentOf('2027-01-01T08:00:00Z', '2027-01-20T08:00:00Z', INDIA)).toBe('1 Jan, 13:30');
  });

  it('leaves out a missing or unreadable time', () => {
    expect(momentOf(null, now, INDIA)).toBe('');
    expect(momentOf('not a date', now, INDIA)).toBe('');
  });
});
