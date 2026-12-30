import { describe, expect, it } from 'vitest';
import { filterEntries, type PaletteEntry } from './palette-match.js';

// ADR 0353: the header's page list forgives word order and a typing mistake, best match first.
const entry = (to: string, text: string, parent = ''): PaletteEntry => ({
  to,
  text,
  hint: parent ? `Screen in ${parent}` : 'Section',
  match: `${text} ${parent}`,
});
const entries = [
  entry('/analytics/breakdowns', 'Problems'),
  entry('/analytics/breakdowns?screen=fix-finder', 'Fix Finder', 'Problems'),
  entry('/analytics/pm', 'Preventive maintenance'),
  entry('/analytics/reports', 'Reports'),
];
const to = (q: string) => filterEntries(entries, q).map((e) => e.to);

describe('the page list forgives how a page is typed', () => {
  it('finds words in any order', () => {
    expect(to('finder fix')).toEqual(['/analytics/breakdowns?screen=fix-finder']);
    expect(to('maintenance preventive')).toEqual(['/analytics/pm']);
  });
  it('forgives a typing mistake', () => {
    expect(to('reprots')).toEqual(['/analytics/reports']);
    expect(to('preventve')).toEqual(['/analytics/pm']);
  });
  it('puts the page that is named first, before pages under it', () => {
    expect(to('problems')).toEqual([
      '/analytics/breakdowns',
      '/analytics/breakdowns?screen=fix-finder',
    ]);
  });
});
