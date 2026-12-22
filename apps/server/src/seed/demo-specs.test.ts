import { describe, expect, it } from 'vitest';
import { sizeOf } from '@uptimo/domain/capacity';
import { demoMachines } from './demo-data.js';
import { demoModels } from './demo-specs.js';

const AT = '2026-12-22T09:00:00.000Z';

describe('demo maker specs (ADR 0280)', () => {
  const models = demoModels(demoMachines(), AT);

  it('gives every CNC model of the demo fleet specs, and no other kind', () => {
    const cnc = new Set(
      demoMachines()
        .filter((m) => m.segment === 'CNC')
        .map((m) => m.model),
    );
    expect(models.map((m) => m.name).sort()).toEqual([...cnc].sort());
    expect(models.every((m) => /^(TC|VC|HC)\d00$/.test(m.key))).toBe(true);
  });

  it('leaves one model without a size on purpose, so the page shows a missing spec', () => {
    const sized = models.map((m) => sizeOf({ ...m, updatedAt: AT } as never));
    expect(sized.filter((s) => s === null)).toHaveLength(1);
    expect(sized.filter((s) => s !== null).length).toBeGreaterThan(3);
  });

  it('keeps every value as typed in, with no person or sheet behind it', () => {
    const values = models.flatMap((m) => Object.values(m.specs));
    expect(values.every((v) => v?.by === null && v.fileName === null && v.at === AT)).toBe(true);
  });
});
