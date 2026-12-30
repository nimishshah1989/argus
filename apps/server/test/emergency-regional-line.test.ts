import {
  EMERGENCY_GUJARATI,
  EMERGENCY_WORDS,
  emergencyShowsGujarati,
  emergencyWordKey,
} from '@uptimo/shared';
import { en } from '@uptimo/shared/i18n';
import { describe, expect, it } from 'vitest';
import { settingsFor } from '../src/seed/cosmos.js';
import { withEmergencyLine } from '../src/seed/emergency-line.js';

// Nimish, 30 Dec: Hindi first, a regional language on request. The emergency screens' Gujarati line becomes a
// per-company choice. Cosmos and Resource keep all three lines exactly as before; the demo and new companies show
// English and Hindi unless they ask for Gujarati. Sound, alerts and who is called do not change.
const GUJARATI = /[\u0A80-\u0AFF]/;
const DEVANAGARI = /[\u0900-\u097F]/;
const words = en as Record<string, string>;
const featuresOf = (settings: Array<[string, unknown]>) =>
  settings.find(([key]) => key === 'features')?.[1] as Record<string, boolean>;

describe('the regional line on the emergency screens', () => {
  it('stays on for every company that has not switched it off, Cosmos and Resource included', () => {
    expect(emergencyShowsGujarati(undefined)).toBe(true);
    expect(emergencyShowsGujarati({})).toBe(true);
    // Cosmos and Resource were written from these settings and never carried the switch.
    expect(emergencyShowsGujarati(featuresOf(settingsFor({})))).toBe(true);
    expect(emergencyShowsGujarati({ [EMERGENCY_GUJARATI]: true })).toBe(true);
    expect(emergencyShowsGujarati({ [EMERGENCY_GUJARATI]: false })).toBe(false);
  });

  it('leaves a company that asks for Gujarati exactly as Cosmos is', () => {
    expect(withEmergencyLine(settingsFor({}), true)).toEqual(settingsFor({}));
  });

  it('switches only the Gujarati line off for one that does not, every other setting unchanged', () => {
    const base = settingsFor({ maintenance: 'A' });
    const without = withEmergencyLine(base, false);
    expect(emergencyShowsGujarati(featuresOf(without))).toBe(false);
    expect(featuresOf(without)).toEqual({ ...featuresOf(base), [EMERGENCY_GUJARATI]: false });
    expect(without.filter(([key]) => key !== 'features')).toEqual(
      base.filter(([key]) => key !== 'features'),
    );
  });

  it('keeps the three-line words and gives each an English and Hindi form without Gujarati', () => {
    expect(words['emergency.tri.title']).toBe('Emergency · आपातकाल · કટોકટી');
    expect(EMERGENCY_WORDS.length).toBeGreaterThanOrEqual(11);
    for (const word of EMERGENCY_WORDS) {
      const three = words[emergencyWordKey(word, true)];
      const two = words[emergencyWordKey(word, false)];
      expect(three, word).toMatch(GUJARATI);
      expect(two, word).toMatch(DEVANAGARI);
      expect(two, word).not.toMatch(GUJARATI);
      expect(two, word).toBe(three!.split(' · ').slice(0, 2).join(' · '));
    }
  });
});
