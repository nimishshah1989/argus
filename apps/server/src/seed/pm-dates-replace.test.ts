import { describe, expect, it } from 'vitest';
import { planMachineReplace, replaceLine, type StoredDate } from './pm-dates-replace.js';
import type { PmVisit } from './pm-dates.js';

const TODAY = '2026-12-21';
const held = (
  id: string,
  plannedOn: string,
  state = 'proposed',
  replaceable = true,
): StoredDate => ({
  id,
  plannedOn,
  state,
  replaceable,
});
const visit = (plannedOn: string): PmVisit => ({
  plannedOn,
  source: 'plan',
  doneOn: null,
  state: 'proposed',
});

describe('replace plan for one machine', () => {
  it('moves a date nobody acted on to the file day it no longer matches', () => {
    const plan = planMachineReplace([held('a', '2026-12-22')], [visit('2027-06-10')], TODAY);
    expect(plan.move).toEqual([{ id: 'a', from: '2026-12-22', to: '2027-06-10', source: 'plan' }]);
    expect(plan.add).toEqual([]);
    expect(plan.cancel).toEqual([]);
    expect(replaceLine('VC-50', plan)).toBe('  VC-50: moved 2026-12-22 -> 2027-06-10');
  });

  it('adds new file days and removes stored ones the file dropped, pairing in date order first', () => {
    const plan = planMachineReplace(
      [held('a', '2027-01-05'), held('b', '2027-03-01'), held('c', '2027-05-01')],
      [visit('2027-01-05'), visit('2027-02-10')],
      TODAY,
    );
    expect(plan.move).toEqual([{ id: 'b', from: '2027-03-01', to: '2027-02-10', source: 'plan' }]);
    expect(plan.cancel).toEqual([{ id: 'c', plannedOn: '2027-05-01' }]);
    expect(plan.add).toEqual([]);
    const more = planMachineReplace([], [visit('2027-01-05')], TODAY);
    expect(more.add).toEqual([{ plannedOn: '2027-01-05', source: 'plan' }]);
  });

  it('never touches a date a person acted on, done history or a past date', () => {
    const plan = planMachineReplace(
      [
        held('done', '2026-06-01', 'done', false),
        held('missed', '2026-12-01', 'missed', false),
        held('confirmed', '2027-01-05', 'confirmed', false),
        held('locked', '2027-02-05', 'locked', false),
        held('withJob', '2027-03-05', 'notified', false),
      ],
      [visit('2027-04-01')],
      TODAY,
    );
    expect(plan.move).toEqual([]);
    expect(plan.cancel).toEqual([]);
    expect(plan.add).toEqual([{ plannedOn: '2027-04-01', source: 'plan' }]);
    expect(plan.keptActedOn).toEqual([
      { plannedOn: '2027-01-05', state: 'confirmed' },
      { plannedOn: '2027-02-05', state: 'locked' },
      { plannedOn: '2027-03-05', state: 'notified' },
    ]);
  });

  it('brings back a cancelled date the file holds again instead of adding a second row', () => {
    const plan = planMachineReplace(
      [held('x', '2027-01-05', 'cancelled', false)],
      [visit('2027-01-05')],
      TODAY,
    );
    expect(plan.restore).toEqual([{ id: 'x', plannedOn: '2027-01-05', source: 'plan' }]);
    expect(plan.add).toEqual([]);
  });

  it('changes nothing when the file matches', () => {
    const plan = planMachineReplace(
      [held('a', '2027-01-05', 'notified')],
      [visit('2027-01-05')],
      TODAY,
    );
    expect(replaceLine('VC-50', plan)).toBeNull();
  });
});
