import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { run } from '../src/index.js';
import { COSMOS_FROM, HISTORY, withFrom } from './history-fixture.js';

/**
 * Bhaven's review row 17, ADR 0228: the default read is labelled "This year", so a plant whose data-from date lies in
 * an earlier year reads from 1 January of the run's year, exactly as if the date were that 1 January. A later
 * data-from date still wins, and a run that names a span is untouched.
 */
const AS_OF = '2026-11-11';
const figuresOf = (from: string) => run(withFrom(HISTORY, from), AS_OF, DEFAULT_PROFILE).figures;

describe('the default read is this year (Bhaven review row 17)', () => {
  it('a data-from date in an earlier year reads from 1 January of the run’s year', () => {
    expect(figuresOf('2022-01-01')).toEqual(figuresOf(COSMOS_FROM));
  });

  it('a data-from date later in the year still wins', () => {
    expect(figuresOf('2026-06-01')).not.toEqual(figuresOf(COSMOS_FROM));
  });
});
