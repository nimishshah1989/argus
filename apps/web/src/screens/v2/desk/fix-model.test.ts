import { describe, expect, it } from 'vitest';
import type { FixSearchCase } from '@uptimo/shared/fix-search';
import { fixDay, fixGroups, fixPageHref, fixSearchUrl } from './fix-model.js';

const item = (ticketId: string, where: FixSearchCase['where']): FixSearchCase => ({
  ticketId,
  machineId: 'm',
  machineCode: 'VC-01',
  date: '2026-12-01',
  problem: 'Spindle overload',
  action: 'Replaced belt',
  spares: 'Belt',
  doneBy: 'Asha Rao',
  hours: 1.5,
  match: 80,
  where,
});

describe('the Desk Fix Finder model', () => {
  it('opens with the machine and words a ticket hands it', () => {
    expect(fixPageHref()).toBe('/desk/fix');
    expect(fixPageHref({ machineId: 'abc', q: ' spindle noise ' })).toBe(
      '/desk/fix?machine=abc&q=spindle+noise',
    );
  });

  it('searches nothing without words or a machine', () => {
    expect(fixSearchUrl('  ', '')).toBeNull();
    expect(fixSearchUrl('', 'abc')).toBe('/api/v1/analytics/fix-search?machineId=abc');
    expect(fixSearchUrl('oil leak', '')).toBe('/api/v1/analytics/fix-search?q=oil+leak');
  });

  it('groups this machine, then its type, then the rest, leaving empty groups out', () => {
    const groups = fixGroups({
      cases: [item('a', 'other'), item('b', 'this-machine'), item('c', 'other')],
    });
    expect(groups.map((group) => [group.where, group.cases.map((c) => c.ticketId)])).toEqual([
      ['this-machine', ['b']],
      ['other', ['a', 'c']],
    ]);
  });

  it('writes a plant day as a date a technician reads', () => {
    expect(fixDay('2026-11-02')).toBe('2 Nov 2026');
    expect(fixDay('soon')).toBe('soon');
  });
});
