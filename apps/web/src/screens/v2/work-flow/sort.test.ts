import { describe, expect, it } from 'vitest';
import type { FlowMonth } from '@uptimo/domain/workflow';
import { sortPeople } from './sort.js';

const person = (name: string, workedMin: number) =>
  ({ personId: name, name, workedMin }) as unknown as FlowMonth['people'][number];
const flow = {
  people: [
    person('Person A', 60),
    person('Person B', 300),
    person('Person C', 300),
    person('Person D', 0),
  ],
} as unknown as FlowMonth;

describe('the Work flow Sort (Bhaven row 69)', () => {
  it('keeps the server name order for Name', () => {
    expect(sortPeople(flow, 'name')).toBe(flow);
  });

  it('puts the most hours logged first, a tie in name order, without touching the reply', () => {
    const before = flow.people.map((p) => p.name);
    expect(sortPeople(flow, 'hours').people.map((p) => p.name)).toEqual([
      'Person B',
      'Person C',
      'Person A',
      'Person D',
    ]);
    expect(flow.people.map((p) => p.name)).toEqual(before);
  });
});
