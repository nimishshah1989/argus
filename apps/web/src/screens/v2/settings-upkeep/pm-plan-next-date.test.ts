import { describe, expect, it } from 'vitest';
import type { PmPlanReply } from '@uptimo/shared/pm';
import { pmTakeaway } from './model.js';
import { pmPlanNextDate, type PmPlanDate } from './pm-plans-spec.js';

/** ADR 0249: a PM plan's next date is its earliest stored date still to be done, never the interval's guess. */

const plan = {
  id: 'plan-a',
  active: true,
  intervalDays: 182,
  lastDoneOn: '2026-06-01',
  createdAt: '2026-01-01T00:00:00Z',
} as PmPlanReply;

const date = (plannedOn: string, state: PmPlanDate['state'], planId = 'plan-a'): PmPlanDate => ({
  planId,
  plannedOn,
  state,
});

describe('a PM plan’s next date', () => {
  it('is the earliest stored date still to be done', () => {
    const dates = [
      date('2026-06-01', 'done'),
      date('2027-06-10', 'proposed'),
      date('2027-01-05', 'confirmed'),
      date('2026-12-01', 'missed'),
      date('2026-12-20', 'cancelled'),
    ];
    expect(pmPlanNextDate(plan, dates)).toBe('2027-01-05');
  });

  it('is none when every stored date is done or missed', () => {
    expect(
      pmPlanNextDate(plan, [date('2026-06-01', 'done'), date('2026-12-01', 'missed')]),
    ).toBeNull();
  });

  it('falls back to the interval only for a plan with no stored date', () => {
    expect(pmPlanNextDate(plan, [date('2027-01-05', 'proposed', 'plan-b')])).toBe('2026-11-30');
  });

  it('feeds the page takeaway: a stored date in the future is not overdue', () => {
    expect(pmTakeaway([plan], '2026-12-21', [date('2027-06-10', 'proposed')])).toEqual({
      total: 1,
      overdue: 0,
      worst: null,
      next: { planId: 'plan-a', dueOn: '2027-06-10' },
    });
    // With no stored dates the interval guess (30 Nov) would have called it 21 days overdue.
    expect(pmTakeaway([plan], '2026-12-21')?.overdue).toBe(1);
  });
});
