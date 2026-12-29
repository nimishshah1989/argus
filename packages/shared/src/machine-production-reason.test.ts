import { describe, expect, it } from 'vitest';
import { machineProductionPatchSchema } from './plant-settings.js';

describe('production switch with a reason (machine tree, S85)', () => {
  it('takes an optional reason for the audit line', () => {
    expect(
      machineProductionPatchSchema.parse({ excludedFromProduction: true, reason: ' Spare ' }),
    ).toEqual({
      excludedFromProduction: true,
      reason: 'Spare',
    });
    expect(machineProductionPatchSchema.parse({ excludedFromProduction: false })).toEqual({
      excludedFromProduction: false,
    });
  });
  it('refuses a reason over 500 characters and anything else', () => {
    expect(
      machineProductionPatchSchema.safeParse({
        excludedFromProduction: true,
        reason: 'x'.repeat(501),
      }).success,
    ).toBe(false);
    expect(machineProductionPatchSchema.safeParse({ reason: 'x' }).success).toBe(false);
  });
});
