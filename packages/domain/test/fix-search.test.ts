import { describe, expect, it } from 'vitest';
import { searchFixes } from '../src/index.js';
import { ENGINE_DATA } from './answer-key/fixture.js';

/**
 * The Desk's Fix Finder (Bhaven's review row 86): a technician types a problem, the chosen machine's own past fixes
 * come first, then its type's, then the rest of the plant, and every case carries what was done, spares, who and hours.
 */

const ORDER = { 'this-machine': 0, 'same-type': 1, other: 2 } as const;

/** The machine with the most production breakdowns in the fixture, so its own history is never empty. */
const BUSY = (() => {
  const counts = new Map<string, number>();
  for (const row of ENGINE_DATA.reports)
    counts.set(row.machineId, (counts.get(row.machineId) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0];
})();

describe('searchFixes', () => {
  it('finds nothing without words or a machine', () => {
    expect(searchFixes(ENGINE_DATA, { query: '  ' }).cases).toEqual([]);
  });

  it('ranks the plant for words alone, every case marked "other" and scored', () => {
    const found = searchFixes(ENGINE_DATA, { query: 'spindle overload' });
    expect(found.cases.length).toBeGreaterThan(0);
    expect(found.cases.length).toBeLessThanOrEqual(40);
    for (const item of found.cases) {
      expect(item.where).toBe('other');
      expect(item.match).toBeGreaterThan(0);
      expect(item.match).toBeLessThanOrEqual(100);
    }
  });

  it('puts the chosen machine first, then its type, then the rest', () => {
    const found = searchFixes(ENGINE_DATA, { query: 'spindle overload', machineId: BUSY });
    const order = found.cases.map((item) => ORDER[item.where]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    for (const item of found.cases) {
      if (item.where === 'this-machine') expect(item.machineId).toBe(BUSY);
      else expect(item.machineId).not.toBe(BUSY);
    }
  });

  it("lists a machine's own breakdowns, newest first, when no words are typed", () => {
    const found = searchFixes(ENGINE_DATA, { query: '', machineId: BUSY });
    expect(found.cases.length).toBeGreaterThan(0);
    expect(
      found.cases.every((item) => item.machineId === BUSY && item.where === 'this-machine'),
    ).toBe(true);
    const dates = found.cases.map((item) => item.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it('carries the spares the report names', () => {
    const found = searchFixes(ENGINE_DATA, { query: '', machineId: BUSY });
    const ids = new Set(ENGINE_DATA.tickets.map((ticket) => ticket.id));
    for (const item of found.cases) {
      expect(ids.has(item.ticketId)).toBe(true);
      expect(typeof item.spares).toBe('string');
    }
  });
});
