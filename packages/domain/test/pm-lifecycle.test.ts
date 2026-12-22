// ADR 0095: the lifecycle of one planned PM date as a pure rule. Every allowed move, every refused one, the
// database's CHECKs on every answer, and the stage the API derives.
import { describe, expect, it } from 'vitest';
import { PM_OCCURRENCE_STATES, type PmOccurrenceState } from '@uptimo/shared';
import {
  canAnswerPm,
  canPlanPm,
  canReadPmOccurrences,
  canStartPm,
  PM_ACTIONS,
  pmMove,
  pmNoticeDue,
  pmOverdue,
  pmStage,
  pmWorkingDay,
  type PmAction,
  type PmMoveInput,
  type PmOccurrenceFacts,
} from '../src/pm-lifecycle.js';
import type { ActorContext } from '../src/types.js';

const NOW = new Date('2027-03-01T06:00:00Z');
const AT = new Date('2027-02-01T06:00:00Z');
/** Planned on Monday 15 March 2027; today is 1 March, 14 days before. */
const PLANNED = '2027-03-15';

const input = (over: Partial<PmMoveInput> = {}): PmMoveInput => ({
  today: '2027-03-01',
  now: NOW,
  noticeDays: 15,
  toleranceDays: 15,
  actorPersonId: 'person-1',
  ...over,
});

function occ(state: PmOccurrenceState, over: Partial<PmOccurrenceFacts> = {}): PmOccurrenceFacts {
  const confirmed = state === 'confirmed' || state === 'locked' || state === 'done';
  return {
    state,
    plannedOn: PLANNED,
    notifiedAt: state === 'proposed' ? null : AT,
    confirmedAt: confirmed ? AT : null,
    confirmedByPersonId: confirmed ? 'person-9' : null,
    lockedAt: state === 'locked' || state === 'done' ? AT : null,
    doneOn: state === 'done' ? '2027-03-15' : null,
    ticketId: state === 'done' ? 'ticket-1' : null,
    ...over,
  };
}

/** The table's CHECKs (migration 0017): what every stored row must satisfy. */
function expectChecks(row: PmOccurrenceFacts): void {
  if (row.state === 'confirmed' || row.state === 'locked') expect(row.confirmedAt).not.toBeNull();
  if (row.state === 'locked') expect(row.lockedAt).not.toBeNull();
  expect(row.state === 'done').toBe(row.doneOn !== null);
}

function next(row: PmOccurrenceFacts, action: PmAction, over: Partial<PmMoveInput> = {}) {
  const result = pmMove(row, action, input(over));
  if (!result.ok) throw new Error(`${action} refused: ${result.message}`);
  expectChecks(result.next);
  return result.next;
}

function refusal(row: PmOccurrenceFacts, action: PmAction, over: Partial<PmMoveInput> = {}) {
  const result = pmMove(row, action, input(over));
  if (result.ok) throw new Error(`${action} was allowed from ${row.state}`);
  return result.code;
}

/** What each move needs to be allowed from a state it accepts. */
const READY: Record<PmAction, Partial<PmMoveInput>> = {
  notify: {},
  confirm: {},
  propose_date: { newDate: '2027-03-17' },
  move: { newDate: '2027-03-17' },
  lock: {},
  unlock: {},
  start: { ticketId: 'ticket-1', today: PLANNED },
  done: { doneOn: PLANNED },
  release: {},
  miss: { today: '2027-03-31' },
  cancel: {},
};

const FROM: Record<PmAction, PmOccurrenceState[]> = {
  notify: ['proposed'],
  confirm: ['proposed', 'notified'],
  propose_date: ['proposed', 'notified', 'confirmed'],
  move: ['proposed', 'notified', 'confirmed', 'locked'],
  lock: ['confirmed'],
  unlock: ['locked'],
  start: ['confirmed', 'locked'],
  done: ['locked'],
  release: ['locked'],
  miss: ['proposed', 'notified', 'confirmed', 'locked'],
  cancel: ['proposed', 'notified', 'confirmed', 'locked'],
};

describe('which state each move starts from', () => {
  for (const action of PM_ACTIONS)
    for (const state of PM_OCCURRENCE_STATES) {
      const allowed = FROM[action].includes(state);
      it(`${action} from ${state} is ${allowed ? 'allowed' : 'refused'}`, () => {
        const needsJob = action === 'done' || action === 'release';
        const row = occ(state, needsJob && state === 'locked' ? { ticketId: 'ticket-1' } : {});
        const result = pmMove(row, action, input(READY[action]));
        expect(result.ok).toBe(allowed);
        if (result.ok) expectChecks(result.next);
        else if (!allowed) expect(result.code).toBe('wrong_state');
      });
    }
});

describe('notify', () => {
  it('fires on the notice day and after, never before, and only once', () => {
    expect(refusal(occ('proposed'), 'notify', { today: '2027-02-27' })).toBe('too_early');
    const told = next(occ('proposed'), 'notify', { today: '2027-02-28' });
    expect(told).toMatchObject({ state: 'notified', notifiedAt: NOW });
    expect(refusal(told, 'notify')).toBe('wrong_state');
    expect(pmNoticeDue(occ('proposed'), '2027-02-28', 15)).toBe(true);
    expect(pmNoticeDue(occ('proposed'), '2027-02-27', 15)).toBe(false);
    expect(pmNoticeDue(occ('notified'), '2027-03-14', 15)).toBe(false);
  });
});

describe('production answers', () => {
  it('confirm records when and who', () => {
    for (const state of ['proposed', 'notified'] as const)
      expect(next(occ(state), 'confirm')).toMatchObject({
        state: 'confirmed',
        plannedOn: PLANNED,
        confirmedAt: NOW,
        confirmedByPersonId: 'person-1',
      });
    expect(
      next(occ('notified'), 'confirm', { actorPersonId: null }).confirmedByPersonId,
    ).toBeNull();
  });

  it('a refusal names another day and is confirmed on it', () => {
    const moved = next(occ('notified'), 'propose_date', { newDate: '2027-03-17' });
    expect(moved).toMatchObject({
      state: 'confirmed',
      plannedOn: '2027-03-17',
      confirmedAt: NOW,
      confirmedByPersonId: 'person-1',
      notifiedAt: AT,
    });
    expect(next(occ('confirmed'), 'propose_date', { newDate: '2027-03-20' }).plannedOn).toBe(
      '2027-03-20',
    );
  });

  it('the new day must be a later working day, and another day', () => {
    const bad = (newDate: string | undefined) =>
      refusal(occ('notified'), 'propose_date', { newDate });
    expect(bad(undefined)).toBe('bad_date');
    expect(bad(PLANNED)).toBe('bad_date');
    expect(bad('2027-03-01')).toBe('bad_date'); // today
    expect(bad('2027-02-26')).toBe('bad_date'); // past
    expect(bad('2027-03-14')).toBe('bad_date'); // a Sunday
    expect(pmWorkingDay('2027-03-14')).toBe(false);
    expect(pmWorkingDay('2027-03-13')).toBe(true);
  });
});

describe('maintenance moves a date', () => {
  it('goes back to proposed on the new day and forgets the notice and the confirmation', () => {
    for (const state of ['proposed', 'notified', 'confirmed'] as const)
      expect(next(occ(state), 'move', { newDate: '2027-03-14' })).toMatchObject({
        state: 'proposed',
        plannedOn: '2027-03-14',
        notifiedAt: null,
        confirmedAt: null,
        confirmedByPersonId: null,
      });
  });

  it('may move to today, never to the past, the same day or with no day', () => {
    expect(next(occ('confirmed'), 'move', { newDate: '2027-03-01' }).plannedOn).toBe('2027-03-01');
    expect(refusal(occ('confirmed'), 'move', { newDate: '2027-02-28' })).toBe('bad_date');
    expect(refusal(occ('confirmed'), 'move', { newDate: PLANNED })).toBe('bad_date');
    expect(refusal(occ('confirmed'), 'move')).toBe('bad_date');
  });

  it('moves a locked date with no job: it is unlocked and production is asked again (Bhaven PM10)', () => {
    const moved = next(occ('locked'), 'move', { newDate: '2027-03-17' });
    expect(moved).toMatchObject({ state: 'proposed', plannedOn: '2027-03-17', lockedAt: null });
    expect(moved.confirmedAt).toBeNull();
  });

  it('cannot move a locked date whose job is open', () => {
    expect(
      refusal(occ('locked', { ticketId: 'ticket-1' }), 'move', { newDate: '2027-03-17' }),
    ).toBe('has_ticket');
  });
});

describe('lock and unlock', () => {
  it('locks a confirmed date and unlocks it while it has no job', () => {
    const locked = next(occ('confirmed'), 'lock');
    expect(locked).toMatchObject({ state: 'locked', lockedAt: NOW, confirmedAt: AT });
    expect(next(locked, 'unlock')).toMatchObject({ state: 'confirmed', lockedAt: null });
    expect(refusal(occ('locked', { ticketId: 'ticket-1' }), 'unlock')).toBe('has_ticket');
  });
});

describe('start', () => {
  it('the daily run starts a locked date on its day or after, never a confirmed one', () => {
    const byJob = { byJob: true, ticketId: 'ticket-1' };
    expect(refusal(occ('locked'), 'start', { ...byJob, today: '2027-03-14' })).toBe('too_early');
    expect(next(occ('locked'), 'start', { ...byJob, today: PLANNED })).toMatchObject({
      state: 'locked',
      ticketId: 'ticket-1',
      lockedAt: AT,
    });
    expect(next(occ('locked'), 'start', { ...byJob, today: '2027-03-20' }).ticketId).toBe(
      'ticket-1',
    );
    expect(refusal(occ('confirmed'), 'start', { ...byJob, today: PLANNED })).toBe('wrong_state');
  });

  it('by hand: from the planned day less the tolerance, and a confirmed date is locked by it', () => {
    const byHand = { ticketId: 'ticket-1', toleranceDays: 2 };
    expect(refusal(occ('confirmed'), 'start', { ...byHand, today: '2027-03-12' })).toBe(
      'too_early',
    );
    expect(next(occ('confirmed'), 'start', { ...byHand, today: '2027-03-13' })).toMatchObject({
      state: 'locked',
      lockedAt: NOW,
      ticketId: 'ticket-1',
    });
    expect(next(occ('locked'), 'start', { ...byHand, today: '2027-03-13' }).lockedAt).toBe(AT);
  });

  it('needs a job, and only one', () => {
    expect(refusal(occ('locked'), 'start', { today: PLANNED })).toBe('no_ticket');
    expect(
      refusal(occ('locked', { ticketId: 'ticket-1' }), 'start', {
        today: PLANNED,
        ticketId: 'ticket-2',
      }),
    ).toBe('has_ticket');
  });
});

describe('the job ends', () => {
  const running = occ('locked', { ticketId: 'ticket-1' });

  it('a closed job makes the date done on the day of the close', () => {
    expect(next(running, 'done', { doneOn: '2027-03-16' })).toMatchObject({
      state: 'done',
      doneOn: '2027-03-16',
      ticketId: 'ticket-1',
    });
    expect(refusal(running, 'done')).toBe('bad_date');
    expect(refusal(occ('locked'), 'done', { doneOn: '2027-03-16' })).toBe('no_ticket');
  });

  it('a cancelled job gives the date back, still locked', () => {
    expect(next(running, 'release')).toMatchObject({ state: 'locked', ticketId: null });
    expect(refusal(occ('locked'), 'release')).toBe('no_ticket');
  });
});

describe('miss and cancel', () => {
  it('misses an open date with no job once the tolerance has passed', () => {
    for (const state of ['proposed', 'notified', 'confirmed', 'locked'] as const) {
      expect(refusal(occ(state), 'miss', { today: '2027-03-30' })).toBe('not_due'); // day 15: still inside
      expect(next(occ(state), 'miss', { today: '2027-03-31' }).state).toBe('missed');
    }
    expect(pmOverdue(occ('confirmed'), '2027-03-18', 2)).toBe(true);
    expect(pmOverdue(occ('confirmed'), '2027-03-17', 2)).toBe(false);
    expect(pmOverdue(occ('done'), '2027-12-01', 2)).toBe(false);
  });

  it('never misses or cancels a date whose job is open', () => {
    const running = occ('locked', { ticketId: 'ticket-1' });
    expect(refusal(running, 'miss', { today: '2027-12-01' })).toBe('has_ticket');
    expect(pmOverdue(running, '2027-12-01', 2)).toBe(false);
    expect(refusal(running, 'cancel')).toBe('has_ticket');
  });

  it('cancels any open date and keeps its facts', () => {
    for (const state of ['proposed', 'notified', 'confirmed', 'locked'] as const)
      expect(next(occ(state), 'cancel')).toMatchObject({ state: 'cancelled', plannedOn: PLANNED });
  });
});

describe('the rule never changes the row it is given', () => {
  it('leaves the input untouched', () => {
    const row = occ('confirmed');
    const copy = { ...row };
    pmMove(row, 'move', input({ newDate: '2027-03-17' }));
    pmMove(row, 'lock', input());
    expect(row).toEqual(copy);
  });
});

describe('stage', () => {
  it('is the state, with locked split by people and job', () => {
    for (const state of PM_OCCURRENCE_STATES)
      if (state !== 'locked') expect(pmStage({ state, ticketId: null }, 3)).toBe(state);
    expect(pmStage({ state: 'locked', ticketId: null }, 0)).toBe('locked');
    expect(pmStage({ state: 'locked', ticketId: null }, 2)).toBe('assigned');
    expect(pmStage({ state: 'locked', ticketId: 'ticket-1' }, 2)).toBe('in_progress');
    expect(pmStage({ state: 'locked', ticketId: 'ticket-1' }, 0)).toBe('in_progress');
    expect(pmStage({ state: 'done', ticketId: 'ticket-1' }, 2)).toBe('done');
    expect(pmStage({ state: 'confirmed', ticketId: null }, 2)).toBe('confirmed');
  });
});

describe('who may act', () => {
  const actor = (role: ActorContext['role'], cell: string | null = null): ActorContext => ({
    role,
    loginId: 'login-1',
    personId: 'person-1',
    shared: false,
    cell,
  });
  const ROLES = [
    'operator',
    'technician',
    'supervisor',
    'head',
    'plant_head',
    'admin',
    'board',
  ] as const;
  const who = (can: (ctx: ActorContext) => boolean) => ROLES.filter((role) => can(actor(role)));

  it('production answers, maintenance plans, a technician may start', () => {
    expect(who((ctx) => canAnswerPm(ctx, 'Cell 1'))).toEqual([
      'supervisor',
      'head',
      'plant_head',
      'admin',
    ]);
    expect(who(canPlanPm)).toEqual(['head', 'admin']);
    expect(who(canStartPm)).toEqual(['technician', 'head', 'admin']);
    expect(who(canReadPmOccurrences)).toEqual([
      'technician',
      'supervisor',
      'head',
      'plant_head',
      'admin',
    ]);
  });

  it('a supervisor with a cell answers only for that cell', () => {
    expect(canAnswerPm(actor('supervisor', 'Cell 1'), 'Cell 1')).toBe(true);
    expect(canAnswerPm(actor('supervisor', 'Cell 1'), 'Cell 2')).toBe(false);
    expect(canAnswerPm(actor('supervisor', 'Cell 1'), null)).toBe(false);
    expect(canAnswerPm(actor('supervisor'), 'Cell 2')).toBe(true);
    expect(canAnswerPm(actor('plant_head', 'Cell 1'), 'Cell 2')).toBe(true);
  });
});
