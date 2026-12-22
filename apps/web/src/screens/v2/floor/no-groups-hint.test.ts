// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { realT } from '../printed-page/test-support.js';
import { reportModel } from './adapter.js';
import { FLOOR_OPERATOR, reportInput } from './fixture.js';

// Bug sweep 22 Dec: on a plant with no machine groups (the demo company, a new plant before setup), the floor said
// "Type the machine, or tap its group below." with nothing below to tap.

describe('the floor report hint', () => {
  it('offers the groups when the plant has them', () => {
    const step = reportModel(FLOOR_OPERATOR, reportInput(), realT).machine;
    if (step.kind !== 'browse') throw new Error('expected browse');
    expect(step.hint).toBe('Type the machine, or tap its group below.');
  });

  it('asks only for the machine when the plant has no groups to tap', () => {
    const data = {
      ...FLOOR_OPERATOR,
      config: {
        ...FLOOR_OPERATOR.config,
        groups: [],
        machines: FLOOR_OPERATOR.config.machines.map((m) => ({ ...m, group_id: null })),
      },
    };
    const step = reportModel(data, reportInput(), realT).machine;
    if (step.kind !== 'browse') throw new Error('expected browse');
    expect(step.segments).toEqual([]);
    expect(step.hint).toBe('Type the machine code or its number.');
  });
});
