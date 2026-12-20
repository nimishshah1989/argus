import { describe, expect, it } from 'vitest';
import { focusOn, personFlowHref, personName, personParam } from './person.js';
import { workFlowSample } from './sample.js';

/** Bhaven's review row 70: one person's work flow is the Work flow page narrowed to them. */
describe('a person’s work flow', () => {
  const flow = workFlowSample();
  const someone = flow.people[0] as { personId: string; name: string };

  it('keeps only their row of the grid, the day and who fixes what', () => {
    const mine = focusOn(flow, someone.personId);
    expect(mine.people).toHaveLength(1);
    expect(mine.people[0]).toMatchObject({ personId: someone.personId });
    expect(mine.fixes.rows.every((r) => r.personId === someone.personId)).toBe(true);
    expect(mine.day?.people.every((p) => p.personId === someone.personId)).toBe(true);
    expect(mine.fixes.categories).toEqual(flow.fixes.categories);
    expect(mine.metrics).toBe(flow.metrics);
  });

  it('names them, and says nothing for someone who logged nothing', () => {
    expect(personName(flow, someone.personId)).toBe(someone.name);
    expect(personName(flow, 'nobody-here')).toBeNull();
    expect(focusOn(flow, 'nobody-here').people).toEqual([]);
  });

  it('reads only an id from the address, and links back to it', () => {
    expect(personParam('p-1')).toBe('p-1');
    expect(personParam('<script>')).toBeNull();
    expect(personParam(null)).toBeNull();
    expect(personFlowHref('p-1')).toBe('/analytics/work-flow?person=p-1');
    expect(personFlowHref('p-1', '2026-11')).toBe('/analytics/work-flow?month=2026-11&person=p-1');
  });
});
