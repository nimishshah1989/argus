import { describe, expect, it } from 'vitest';
import { DEFAULT_LEAVE_SETTINGS, type LeaveSettings } from '@uptimo/shared/leave';
import {
  leaveBalance,
  leaveDays,
  leaveProblem,
  leaveYearOf,
  mayCancelLeave,
  overAllowance,
  type LeaveRow,
} from '../src/approvals/index.js';

const settings: LeaveSettings = {
  types: [
    { code: 'casual', label: 'Casual', daysPerYear: 7 },
    { code: 'unpaid', label: 'Without pay', daysPerYear: null },
  ],
  yearStartsMonth: 4,
};

const row = (from: string, to: string, days: number, status: LeaveRow['status']): LeaveRow => ({
  from,
  to,
  days,
  status,
  typeCode: 'casual',
});

describe('leave rules (ADR 0431)', () => {
  it('counts calendar days, or half a day', () => {
    expect(leaveDays('2027-01-04', '2027-01-06', false)).toBe(3);
    expect(leaveDays('2027-02-28', '2027-03-01', false)).toBe(2);
    expect(leaveDays('2027-01-04', '2027-01-04', true)).toBe(0.5);
    expect(leaveDays('2027-01-06', '2027-01-04', false)).toBe(0);
  });

  it('finds the leave year from the company start month', () => {
    expect(leaveYearOf('2027-01-15', 4)).toEqual({ from: '2026-04-01', to: '2027-03-31' });
    expect(leaveYearOf('2027-04-01', 4)).toEqual({ from: '2027-04-01', to: '2028-03-31' });
    expect(leaveYearOf('2027-12-31', 1)).toEqual({ from: '2027-01-01', to: '2027-12-31' });
    expect(leaveYearOf('2028-02-10', 3)).toEqual({ from: '2027-03-01', to: '2028-02-29' });
  });

  it('balance counts approved as taken and waiting apart, in the year of the first day', () => {
    const rows = [
      row('2026-05-01', '2026-05-02', 2, 'approved'),
      row('2027-01-10', '2027-01-10', 1, 'waiting'),
      row('2026-06-01', '2026-06-01', 1, 'refused'),
      row('2027-04-02', '2027-04-02', 1, 'approved'),
    ];
    const [casual, unpaid] = leaveBalance(settings.types, rows, leaveYearOf('2027-01-01', 4));
    expect(casual).toEqual({
      typeCode: 'casual',
      label: 'Casual',
      allowed: 7,
      taken: 2,
      waiting: 1,
      left: 5,
    });
    expect(unpaid!.left).toBeNull();
  });

  it('names what is wrong with a new request', () => {
    const base = { typeCode: 'casual', halfDay: false, from: '2027-01-04', to: '2027-01-05' };
    expect(leaveProblem(base, settings, [])).toBeNull();
    expect(leaveProblem({ ...base, to: '2027-01-03' }, settings, [])).toBe('bad_dates');
    // A day that does not exist is refused, not moved to the next one.
    expect(leaveProblem({ ...base, from: '2027-02-29', to: '2027-03-01' }, settings, [])).toBe(
      'bad_dates',
    );
    expect(leaveProblem({ ...base, halfDay: true }, settings, [])).toBe('half_day_needs_one_day');
    expect(leaveProblem({ ...base, typeCode: 'sick' }, settings, [])).toBe('unknown_type');
    expect(leaveProblem({ ...base, to: '2027-09-01' }, settings, [])).toBe('too_long');
    expect(leaveProblem(base, settings, [row('2027-01-05', '2027-01-08', 4, 'waiting')])).toBe(
      'overlaps',
    );
    expect(
      leaveProblem(base, settings, [row('2027-01-05', '2027-01-08', 4, 'refused')]),
    ).toBeNull();
  });

  it('says how far a request goes over its allowance, counting waiting days', () => {
    const rows = [
      row('2026-05-01', '2026-05-05', 5, 'approved'),
      row('2026-06-01', '2026-06-01', 1, 'waiting'),
    ];
    const n = { typeCode: 'casual', halfDay: false, from: '2027-01-04', to: '2027-01-06' };
    expect(overAllowance(n, settings, rows)).toBe(2);
    expect(overAllowance({ ...n, typeCode: 'unpaid' }, settings, rows)).toBe(0);
  });

  it('a request is taken back while waiting, or before its first day once approved', () => {
    expect(mayCancelLeave('waiting', '2026-12-01', '2027-01-01')).toBe(true);
    expect(mayCancelLeave('approved', '2027-01-02', '2027-01-01')).toBe(true);
    expect(mayCancelLeave('approved', '2027-01-01', '2027-01-01')).toBe(false);
    expect(mayCancelLeave('refused', '2027-02-01', '2027-01-01')).toBe(false);
  });

  it('a company that set nothing has one plain type and January years', () => {
    expect(DEFAULT_LEAVE_SETTINGS.types).toEqual([
      { code: 'leave', label: 'Leave', daysPerYear: null },
    ]);
    expect(DEFAULT_LEAVE_SETTINGS.yearStartsMonth).toBe(1);
  });
});
