import { describe, expect, it } from 'vitest';
import { draftAmount, draftBody, emptyDraft, inr, shiftMonth, withRoute } from './model.js';

const RATES = { twoWheeler: 375, fourWheeler: 700 };

describe('travel trip form (ADR 0420)', () => {
  it('needs both places, times 1-20 and a km above 0 before Save', () => {
    const draft = emptyDraft('2026-12-02');
    expect(draftBody(draft)).toBeNull();
    expect(draftBody({ ...draft, from: 'Plant 1', to: 'Plant 2', kmEach: '4' })).toEqual({
      date: '2026-12-02',
      from: 'Plant 1',
      to: 'Plant 2',
      times: 1,
      kmEach: 4,
      vehicle: 'two_wheeler',
    });
    expect(draftBody({ ...draft, from: 'a', to: 'b', kmEach: '4', times: '0' })).toBeNull();
    expect(draftBody({ ...draft, from: 'a', to: 'b', kmEach: '4,5' })?.kmEach).toBe(4.5);
    const ok = { ...draft, from: 'a', to: 'b' };
    expect(draftBody({ ...ok, kmEach: '4', times: '21' })).toBeNull();
    expect(draftBody({ ...ok, kmEach: '4', times: '20' })?.times).toBe(20);
    expect(draftBody({ ...ok, kmEach: '0' })).toBeNull();
    // 0.04 km rounds to 0 before sending, which the server refuses: Save stays off
    expect(draftBody({ ...ok, kmEach: '0.04' })).toBeNull();
    expect(draftBody({ ...ok, kmEach: '501' })).toBeNull();
    expect(draftBody({ ...ok, kmEach: '500' })?.kmEach).toBe(500);
  });

  it('shows what the trip is worth at the rate of its vehicle', () => {
    const draft = { ...emptyDraft('2026-12-02'), from: 'a', to: 'b', times: '2', kmEach: '4' };
    expect(draftAmount(draft, RATES)).toBe(3000);
    expect(draftAmount({ ...draft, vehicle: 'four_wheeler' }, RATES)).toBe(5600);
    expect(draftAmount(draft, { ...RATES, twoWheeler: null })).toBeNull();
    expect(inr(89250)).toBe('₹892.50');
    expect(inr(1234500)).toBe('₹12,345.00');
  });

  it('fills the places, km and vehicle from a used route, keeping the date and times', () => {
    const draft = { ...emptyDraft('2026-12-05'), times: '2' };
    const filled = withRoute(draft, {
      from: 'A',
      to: 'B',
      kmEach: 6,
      vehicle: 'four_wheeler',
      uses: 3,
    });
    expect(filled).toMatchObject({
      date: '2026-12-05',
      times: '2',
      from: 'A',
      to: 'B',
      kmEach: '6',
      vehicle: 'four_wheeler',
    });
  });

  it('steps months across the year end', () => {
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
});
