import { describe, expect, it } from 'vitest';
import type { ActorContext } from '@uptimo/domain';
import type { PmDate } from '../../pm-dates/model.js';
import type { PmCalendarReply } from '@uptimo/shared';
import { closedJobs, isSunday, pmTabOf } from './model.js';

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

  it('keeps a raised job nobody has started under Due now, with Start work for whoever may start it', () => {
    const job = date('1', 'in_progress', '2026-12-22', {
      ticket: { id: 't1', ref: 'PMD-1', status: 'open' },
    });
    const tab = pmTabOf([job], head, TODAY);
    expect(tab.working).toEqual([]);
    expect(tab.due.map((r) => r.step)).toEqual(['begin']);
    expect(pmTabOf([job], operator, TODAY).due.map((r) => r.step)).toEqual(['job']);
  });

  it('says from which day a coming PM may start: its day less its own tolerance', () => {
    const near = date('1', 'locked', '2026-12-26', { toleranceDays: 2 });
    const wide = date('2', 'locked', '2026-12-28', { toleranceDays: 7 });
    const tab = pmTabOf([near, wide], head, TODAY);
    expect(tab.agreed.map((r) => [r.item.id, r.startFrom])).toEqual([['1', '2026-12-24']]);
    expect(tab.due.map((r) => [r.item.id, r.startFrom])).toEqual([['2', null]]);
  });

  it('lists PM jobs closed without a planned date as done, the last 14 days only, newest first', () => {
    const item = (ticketId: string, scheduledOn: string, extra: object = {}) => ({
      occurrenceId: null,
      stage: 'done',
      planId: null,
      machineId: `m-${ticketId}`,
      machineCode: ticketId,
      title: 'PM',
      scheduledOn,
      ticketId,
      ...extra,
    });
    const calendar = {
      items: [
        item('j1', '2026-12-15'),
        item('j2', '2026-12-19'),
        item('old', '2026-12-01'),
        item('held', '2026-12-18', { occurrenceId: 'o1' }),
        item('open', '2026-12-18', { stage: null }),
      ],
    } as unknown as PmCalendarReply;
    const stored = date('5', 'done', '2026-12-18', { doneOn: '2026-12-18' });
    const tab = pmTabOf([stored], head, TODAY, closedJobs(calendar));
    expect(tab.done.map((r) => [r.item.id, r.step])).toEqual([
      ['j2', 'report'],
      ['5', 'report'],
      ['j1', 'report'],
    ]);
  });
});
