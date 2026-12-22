import i18n from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import { isUnnumberedPm, shownRef } from './ticket-ref.js';

describe('shownRef (ADR 0276)', () => {
  beforeAll(async () => {
    await i18n.init({
      lng: 'en',
      resources: { en: { translation: { 'pm.unnumbered': 'PM, not numbered yet' } } },
    });
  });

  it('hides a PM job’s provisional reference and shows every real one as it is', () => {
    expect(isUnnumberedPm('PMD-0007')).toBe(true);
    expect(shownRef('PMD-0007')).toBe('PM, not numbered yet');
    expect(['PM-0003', 'WR-51457', 'BD-0626'].map(shownRef)).toEqual([
      'PM-0003',
      'WR-51457',
      'BD-0626',
    ]);
  });
});
