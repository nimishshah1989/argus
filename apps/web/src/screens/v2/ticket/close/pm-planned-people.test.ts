// "Who did it" on a PM report names everyone put on its date, and says who has no time on the job (roles check, 23 Dec).
import { describe, expect, it } from 'vitest';
import { DETAIL } from '../fixture.js';
import { peopleOnJob, plannedOnly } from './pm-close-parts.js';

describe('the people put on a PM', () => {
  const [on] = peopleOnJob(DETAIL);

  it('lists the ones who are not on the job yet, and nobody twice', () => {
    const away = '00000000-0000-4000-8000-0000000000aa';
    expect(plannedOnly({ ...DETAIL, pmPlannedPeople: [on!.personId, away] })).toEqual([away]);
  });

  it('is empty for a job with no planned date', () => {
    expect(plannedOnly(DETAIL)).toEqual([]);
  });
});
