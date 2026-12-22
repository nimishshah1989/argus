import { describe, expect, it } from 'vitest';
import { productionDate } from './reportFields.js';

/** DOMAIN §5: a night-shift moment after midnight belongs to the day its shift started (re-test, 22 Dec). */
const shifts = [
  { id: 's1', code: '1', name: '1', starts_at: '05:00', ends_at: '18:30', crosses_midnight: false },
  { id: 's2', code: '2', name: '2', starts_at: '18:29', ends_at: '05:00', crosses_midnight: true },
];

describe('productionDate', () => {
  it('dates 04:23 IST in shift 2 by the evening shift 2 started', () => {
    expect(productionDate(shifts, 'Asia/Kolkata', new Date('2026-12-22T22:53:00Z'))).toBe(
      '2026-12-22',
    );
  });
  it('keeps the calendar day before midnight, in the day shift, and with no shifts', () => {
    expect(productionDate(shifts, 'Asia/Kolkata', new Date('2026-12-22T16:00:00Z'))).toBe(
      '2026-12-22',
    );
    expect(productionDate(shifts, 'Asia/Kolkata', new Date('2026-12-23T03:00:00Z'))).toBe(
      '2026-12-23',
    );
    expect(productionDate([], 'Asia/Kolkata', new Date('2026-12-22T22:53:00Z'))).toBe('2026-12-23');
  });
  it('crosses a month and a year end', () => {
    expect(productionDate(shifts, 'Asia/Kolkata', new Date('2026-12-31T20:00:00Z'))).toBe(
      '2026-12-31',
    );
  });
});
