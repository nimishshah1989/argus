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

/**
 * Honest match scores (1 Jan 2027): a word no past case uses used to be dropped before scoring, so on a log without
 * "pallet" or "clamp" the question "pallet clamp alarm" was scored as "alarm" alone and every alarm showed 100%.
 */
describe('searchFixes match scores', () => {
  const ids = (query: string) =>
    searchFixes(ENGINE_DATA, { query }).cases.map((item) => item.ticketId);

  it('keeps a full match for a question every word of which the log uses', () => {
    expect(searchFixes(ENGINE_DATA, { query: 'spindle overload' }).cases[0]?.match).toBe(100);
  });

  it('never shows a strong match when a key word of the question is in no past case', () => {
    expect(searchFixes(ENGINE_DATA, { query: 'alarm' }).cases[0]?.match).toBe(100);
    expect(searchFixes(ENGINE_DATA, { query: 'qzxv alarm' }).cases).toEqual([]);
    const found = searchFixes(ENGINE_DATA, { query: 'spindle overload qzxv' });
    expect(found.cases.length).toBeGreaterThan(0);
    for (const item of found.cases) expect(item.match).toBeLessThan(60);
    expect(found.cases[0]?.ticketId).toBe(ids('spindle overload')[0]);
  });

  it('finds nothing for words no past case uses', () => {
    expect(searchFixes(ENGINE_DATA, { query: 'qzxv wjkq' }).cases).toEqual([]);
  });

  it('puts a swapped-letter slip right, so the real fixes rank first', () => {
    const slipped = searchFixes(ENGINE_DATA, { query: 'spindel overlod' }).cases;
    expect(slipped[0]?.match).toBe(100);
    expect(slipped.slice(0, 5).map((item) => item.ticketId)).toEqual(
      ids('spindle overload').slice(0, 5),
    );
  });
});

/** Hindi and Gujarati filler typed in Latin letters says nothing about the fault (coordinator, 1 Jan 2027). */
describe('searchFixes filler words', () => {
  const top = (query: string) =>
    searchFixes(ENGINE_DATA, { query }).cases.map((item) => [item.ticketId, item.match]);

  it('scores "spindle overload ho gaya" as "spindle overload"', () => {
    expect(top('spindle overload ho gaya')).toEqual(top('spindle overload'));
  });

  it('scores "coolant leak thay che" as "coolant leak"', () => {
    expect(top('coolant leak thay che')).toEqual(top('coolant leak'));
  });

  it('keeps "lag" and "pan", which are also fault words in English', () => {
    expect(top('axis lag')).not.toEqual(top('axis'));
    expect(top('coolant pan')).not.toEqual(top('coolant'));
  });

  it('finds nothing for filler alone', () => {
    expect(searchFixes(ENGINE_DATA, { query: 'ho gaya hai' }).cases).toEqual([]);
  });
});
