import { describe, expect, it } from 'vitest';
import { doneElsewhere, takesTime } from '../src/pm-day.js';

const day = '2026-12-30';

describe('a PM done on another day than its planned one', () => {
  it('takes no time on the planned day', () => {
    expect(doneElsewhere({ stage: 'done', doneOn: '2026-12-23' }, day)).toBe(true);
    expect(takesTime({ stage: 'done', doneOn: '2026-12-23' }, day)).toBe(false);
  });
  it('still counts when it was done that day, or when nobody recorded the day', () => {
    expect(takesTime({ stage: 'done', doneOn: day }, day)).toBe(true);
    expect(takesTime({ stage: 'done' }, day)).toBe(true);
  });
  it('leaves the others as they were: a missed one does not count, a planned one does', () => {
    expect(takesTime({ stage: 'missed' }, day)).toBe(false);
    expect(takesTime({ stage: 'confirmed' }, day)).toBe(true);
    expect(takesTime({ stage: null }, day)).toBe(true);
  });
});
