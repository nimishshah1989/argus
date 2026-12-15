// ADR 0095, two rules the review of the lifecycle spine asked about: the day production may name, and the stage of a
// locked date whose job has already ended.
import { describe, expect, it } from 'vitest';
import { pmMove, pmStage, type PmMoveInput, type PmOccurrenceFacts } from '../src/pm-lifecycle.js';

/** Planned on Monday 15 March 2027; today is Monday 1 March. */
const notified: PmOccurrenceFacts = {
  state: 'notified',
  plannedOn: '2027-03-15',
  notifiedAt: new Date('2027-02-28T06:00:00Z'),
  confirmedAt: null,
  confirmedByPersonId: null,
  lockedAt: null,
  doneOn: null,
  ticketId: null,
};

const input = (newDate: string): PmMoveInput => ({
  today: '2027-03-01',
  now: new Date('2027-03-01T06:00:00Z'),
  noticeDays: 15,
  toleranceDays: 15,
  actorPersonId: 'person-1',
  newDate,
});

describe('the day production names', () => {
  it('may be earlier than the date it replaces, as long as it is a working day after today', () => {
    const sooner = pmMove(notified, 'propose_date', input('2027-03-09'));
    expect(sooner).toMatchObject({
      ok: true,
      next: { state: 'confirmed', plannedOn: '2027-03-09' },
    });
    const later = pmMove(notified, 'propose_date', input('2027-03-18'));
    expect(later).toMatchObject({
      ok: true,
      next: { state: 'confirmed', plannedOn: '2027-03-18' },
    });
  });

  it('is never today, a past day, a Sunday or the day the PM already has', () => {
    for (const day of ['2027-03-01', '2027-02-26', '2027-03-07', '2027-03-15'])
      expect(pmMove(notified, 'propose_date', input(day)), day).toMatchObject({
        ok: false,
        code: 'bad_date',
      });
  });
});

describe('the stage of a locked date, given its job’s own status', () => {
  const withJob = { state: 'locked', ticketId: 'ticket-1' } as const;

  it('is in progress while the job is open, being worked or waiting, or its status was not read', () => {
    for (const status of ['open', 'working', 'waiting', undefined, null])
      expect(pmStage(withJob, 2, status), String(status)).toBe('in_progress');
  });

  it('is done once the job has closed, though the date has not been settled yet', () => {
    expect(pmStage(withJob, 2, 'closed')).toBe('done');
  });

  it('is the date without a job once the job was cancelled', () => {
    expect(pmStage(withJob, 2, 'cancelled')).toBe('assigned');
    expect(pmStage(withJob, 0, 'cancelled')).toBe('locked');
  });

  it('ignores a status when the date holds no job or is not locked', () => {
    expect(pmStage({ state: 'locked', ticketId: null }, 1, 'closed')).toBe('assigned');
    expect(pmStage({ state: 'confirmed', ticketId: null }, 1, 'closed')).toBe('confirmed');
  });
});
