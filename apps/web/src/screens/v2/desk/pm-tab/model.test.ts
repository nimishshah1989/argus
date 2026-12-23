import { describe, expect, it } from 'vitest';
import type { ActorContext } from '@uptimo/domain';
import type { PmDate } from '../../pm-dates/model.js';
import { isSunday, pmTabOf } from './model.js';

const head: ActorContext = {
  role: 'head',
  loginId: 'l1',
  personId: 'p1',
  shared: false,
  cell: null,
  grants: null,
};
const operator: ActorContext = { ...head, role: 'operator' };

const date = (
  id: string,
  stage: PmDate['stage'],
  plannedOn: string,
  extra: Partial<PmDate> = {},
): PmDate =>
  ({
    id,
    machineId: `m-${id}`,
    machineCode: `TC-${id}`,
    cell: 'Cell A',
    planId: 'plan',
    planTitle: 'PM',
    intervalDays: 90,
    lastDoneOn: null,
    plannedOn,
    toleranceDays: 7,
    source: 'manual',
    state: stage === 'in_progress' || stage === 'assigned' ? 'locked' : stage,
    stage,
    notifiedAt: null,
    confirmedAt: null,
    confirmedByPersonId: null,
    lockedAt: null,
    doneOn: null,
    assignments: [],
    ticket: null,
    ...extra,
  }) as PmDate;

const TODAY = '2026-12-23';

describe('the Desk PM tab', () => {
  it('sorts dates into the flow with one next step each', () => {
    const items = [
      date('1', 'in_progress', '2026-12-22', {
        ticket: { id: 't1', ref: 'PMD-1', status: 'working' },
      }),
      date('2', 'locked', '2026-12-25'),
      date('3', 'proposed', '2027-01-04'),
      date('4', 'confirmed', '2027-02-10'),
      date('5', 'done', '2026-12-20', {
        doneOn: '2026-12-20',
        ticket: { id: 't5', ref: 'PM-5', status: 'closed' },
      }),
      date('6', 'done', '2026-11-01', { doneOn: '2026-11-01' }),
      date('7', 'cancelled', '2026-12-28'),
    ];
    const tab = pmTabOf(items, head, TODAY);
    expect(tab.working.map((r) => [r.item.id, r.step])).toEqual([['1', 'fill']]);
    expect(tab.due.map((r) => [r.item.id, r.step])).toEqual([['2', 'start']]);
    expect(tab.waiting.map((r) => r.item.id)).toEqual(['3']);
    expect(tab.agreed.map((r) => [r.item.id, r.step])).toEqual([['4', 'open']]);
    expect(tab.done.map((r) => [r.item.id, r.step])).toEqual([['5', 'report']]);
  });

  it('offers start only to a role that may start', () => {
    const tab = pmTabOf([date('2', 'locked', '2026-12-25')], operator, TODAY);
    expect(tab.due[0]?.step).not.toBe('start');
  });

  it('marks a date past its window as late', () => {
    const tab = pmTabOf([date('2', 'locked', '2026-12-10')], head, TODAY);
    expect(tab.due[0]?.late).toBe(true);
  });

  it('knows Sunday', () => {
    expect(isSunday('2026-12-27')).toBe(true);
    expect(isSunday('2026-12-28')).toBe(false);
  });
});
