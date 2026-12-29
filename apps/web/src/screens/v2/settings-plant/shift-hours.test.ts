import { describe, expect, it } from 'vitest';
import type { ShiftReply } from '@uptimo/shared/plant-settings';
import { shiftsTakeaway } from './model.js';

const shift = (startsAt: string, endsAt: string) =>
  ({ id: startsAt, code: startsAt, startsAt, endsAt, active: true }) as unknown as ShiftReply;

describe('Shifts takeaway hours', () => {
  it('prints whole minutes as one decimal, not a long fraction', () => {
    const lead = shiftsTakeaway([shift('08:00', '18:30'), shift('18:29', '05:00')], 20);
    expect(lead?.totalHours).toBe(21);
    const odd = shiftsTakeaway([shift('08:00', '08:01')], null);
    expect(String(odd?.totalHours)).toBe('0');
  });
});
