import { describe, expect, it } from 'vitest';
import { momentText } from './ticket-rows.js';

/** "Reported 13:19" on a ticket 39 days old read as today (Nimish's Desk, 24 Dec): any other day shows its date. */
describe('momentText', () => {
  const now = new Date(2026, 11, 24, 10, 0).toISOString();

  it('shows the clock time alone for today', () => {
    expect(momentText(new Date(2026, 11, 24, 8, 5).toISOString(), now)).toBe('08:05');
  });

  it('adds the date for another day, even one under 24 hours ago', () => {
    expect(momentText(new Date(2026, 10, 14, 13, 19).toISOString(), now)).toBe('14 Nov, 13:19');
    expect(momentText(new Date(2026, 11, 23, 23, 50).toISOString(), now)).toBe('23 Dec, 23:50');
  });

  it('adds the year for another year', () => {
    expect(momentText(new Date(2025, 11, 30, 9, 0).toISOString(), now)).toContain('2025');
  });
});
