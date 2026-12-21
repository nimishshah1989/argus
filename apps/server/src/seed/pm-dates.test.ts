import { describe, expect, it } from 'vitest';
import { mapPmDates, sourceOf, type PmDateRow } from './pm-dates.js';

const row = (machine: string, planDate: string, doneDate = '', source = 'plan'): PmDateRow => ({
  machine,
  planDate,
  source,
  recordId: `pm_${machine}_${planDate}`,
  doneDate,
});

describe('PM dates from the export (pm:dates)', () => {
  const rows = [
    row('TC-3', '2026-01-02', '2026-01-03'),
    row('TC-3', '2026-04-02'),
    row('TC-3', '2026-07-01', '', 'auto'),
    row('TC-3', '2027-01-01', '', 'rule'),
    row('TC-3', '2027-01-01'),
    row('VC-6', 'soon'),
    row('', '2026-05-05'),
  ];

  it('loads every date with past undone ones as missed, one plan per machine', () => {
    const { plans, skipped } = mapPmDates(rows, { today: '2026-12-15', past: 'all' });
    expect(plans).toHaveLength(1);
    const [tc3] = plans;
    expect(tc3!.visits.map((v) => [v.plannedOn, v.state, v.source])).toEqual([
      ['2026-01-02', 'done', 'plan'],
      ['2026-04-02', 'missed', 'plan'],
      ['2026-07-01', 'missed', 'suggested'],
      ['2027-01-01', 'proposed', 'rule'],
    ]);
    expect(tc3!.lastDoneOn).toBe('2026-01-03');
    expect(tc3!.intervalDays).toBe(90);
    expect(skipped).toEqual({ badDate: 1, pastNotDone: 0, duplicate: 1, noMachine: 1 });
  });

  it('can leave out past dates that are not done', () => {
    const { plans, skipped } = mapPmDates(rows, { today: '2026-12-15', past: 'done' });
    expect(plans[0]!.visits.map((v) => v.plannedOn)).toEqual(['2026-01-02', '2027-01-01']);
    expect(skipped.pastNotDone).toBe(2);
  });

  it('maps his sources onto the plant’s', () => {
    expect(['auto', 'plan', 'rule', 'manual', 'odd'].map(sourceOf)).toEqual([
      'suggested',
      'plan',
      'rule',
      'manual',
      'plan',
    ]);
  });
  it('keeps the target date, machine shift and routine of each date', () => {
    const { plans } = mapPmDates(
      [
        { ...row('VC-6', '2027-02-10'), targetDate: '2027-02-03', machineShift: 'yes' },
        { ...row('VC-6', '2027-05-10'), targetDate: 'soon', routine: 'Yes' },
      ],
      { today: '2026-12-15', past: 'all' },
    );
    expect(
      plans[0]!.visits.map((v) => [v.plannedOn, v.targetOn, v.machineShift, v.routine]),
    ).toEqual([
      ['2027-02-10', '2027-02-03', true, false],
      ['2027-05-10', null, false, true],
    ]);
  });
});
