import { describe, expect, it } from 'vitest';
import { demoPmPlans } from './demo-data.js';
import { PM_FORMS } from './pm-forms.js';

describe('the plant PM forms the demo uses (ADR 0275)', () => {
  it('holds the nine machine types, every point with its text and section', () => {
    expect(Object.keys(PM_FORMS).sort()).toEqual(
      ['CAM', 'DCMC', 'GRD', 'HMC', 'S', 'TC', 'TMC', 'VC', 'VTL'].sort(),
    );
    for (const form of Object.values(PM_FORMS)) {
      const ticks = form.items.filter((item) => item.kind === 'tick');
      expect(ticks.length).toBeGreaterThan(10);
      for (const item of form.items) {
        expect(item.label?.length).toBeGreaterThan(3);
        expect(item.section).toBeTruthy();
        // The form states no limits and no mandatory points: none are made up.
        expect(item.mandatory).toBeUndefined();
        if (item.kind === 'reading') expect([item.min, item.max]).toEqual([undefined, undefined]);
      }
    }
  });

  it('gives each demo machine of a type with a form that form, texts and all', () => {
    const plans = demoPmPlans('2026-12-22');
    const turning = plans.find((plan) => plan.machineId === 'TC-01');
    expect(turning?.checklist).toEqual(PM_FORMS.TC.items);
    expect(plans.find((plan) => plan.machineId === 'GR-01')?.checklist).toEqual(PM_FORMS.GRD.items);
    // A type the plant has no form for keeps numbered points.
    const compressor = plans.find((plan) => plan.machineId === 'CP-01');
    expect(compressor?.checklist.every((item) => item.kind === 'tick' && !item.label)).toBe(true);
  });
});
