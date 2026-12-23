import { describe, expect, it } from 'vitest';
import { monthDaysOf } from './month-days.js';

describe('the days a month chart reads from the figures read (ADR 0321)', () => {
  it('takes the run date, the first record and the run’s year on the default read', () => {
    expect(monthDaysOf({ asOf: '2026-12-23', firstDay: '2025-12-12' })).toEqual({
      asOf: '2026-12-23',
      firstDay: '2025-12-12',
      year: 2026,
    });
  });

  it('takes a one-year span’s own year, and nothing before the read is there', () => {
    const period = { from: '2025-01-01', to: '2025-12-31' };
    expect(monthDaysOf({ asOf: '2025-12-31', period })?.year).toBe(2025);
    expect(monthDaysOf({ asOf: '2026-12-23', period })).toEqual({ asOf: '2026-12-23', year: 2025 });
    expect(monthDaysOf(undefined)).toBeNull();
  });
});
