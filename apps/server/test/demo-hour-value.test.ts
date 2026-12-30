import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, PROFILE_KEYS, profileRuleProblem } from '@uptimo/shared';
import { DEMO_PROFILE } from '../src/seed/demo-data.js';

// Bhaven, 30 Dec: the invented demo company values a lost machine hour at ₹1,000. Real companies keep the product
// default until they set their own, so only the demo's stored profile changes.
describe('demo analytics profile', () => {
  it('values a demo machine hour at ₹1,000 and leaves the product default alone', () => {
    expect(DEMO_PROFILE.mmThroughput).toBe(1000);
    expect(DEFAULT_PROFILE.mmThroughput).toBe(1800);
  });

  it('is a whole profile that passes the profile rules, so the settings screen shows every number', () => {
    for (const key of PROFILE_KEYS) expect(typeof DEMO_PROFILE[key]).toBe('number');
    expect(profileRuleProblem(DEMO_PROFILE)).toBeNull();
  });
});
