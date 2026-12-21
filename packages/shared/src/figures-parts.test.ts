import { describe, expect, it } from 'vitest';
import { checklistCount, packIds, unpackIds } from './figures-parts.js';

const ids = (n: number, from = 0) =>
  Array.from(
    { length: n },
    (_, i) => `00000000-0000-4000-8000-${String(from + i).padStart(12, '0')}`,
  );

const reply = {
  asOf: '2026-12-20',
  figures: [
    { key: 'a', drill: { type: 'ticket', ids: ids(30) } },
    { key: 'b', drill: { type: 'ticket', ids: ids(30) } },
    { key: 'c', drill: { type: 'machine', ids: ids(3) } },
    { key: 'd', drill: { type: 'ticket', ids: ids(25, 100) } },
  ],
};

describe('figures parts (ADR 0262)', () => {
  it('sends each long list of ids once and puts every list back as it was', () => {
    const packed = packIds(reply);
    expect(packed.idSets).toHaveLength(2);
    expect(packed.figures.map((f) => (f.drill as { set?: number }).set)).toEqual([
      0,
      0,
      undefined,
      1,
    ]);
    expect(packed.figures[2]!.drill.ids).toEqual(ids(3));
    expect(unpackIds(packed)).toEqual(reply);
  });

  it('leaves a reply that was never packed as it was', () => {
    expect(unpackIds(reply)).toBe(reply);
  });

  it('counts the checklist’s records to fix', () => {
    expect(checklistCount({ items: [{}, {}, {}] })).toBe(3);
    expect(checklistCount(null)).toBe(0);
    expect(checklistCount({ items: 'x' })).toBe(0);
  });
});
