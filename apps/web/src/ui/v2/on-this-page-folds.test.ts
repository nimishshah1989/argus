import { describe, expect, it } from 'vitest';
import { openSections } from './on-this-page.js';

describe('On this page names only what is open (ADR 0075)', () => {
  it('leaves out a section whose heading sits in a closed fold, and keeps one in an open fold or none', () => {
    const sections = [
      { id: 'fix-first', title: 'Fix first' },
      { id: 'mttr-by-category', title: 'MTTR by category' },
      { id: 'mttr-by-cell', title: 'MTTR by cell' },
      { id: 'gone', title: 'Not drawn yet' },
    ];
    // No DOM here: a heading stands in with the one thing `openSections` asks of it.
    const closedFold = new Set(['mttr-by-category']);
    const find = (id: string) =>
      id === 'gone'
        ? null
        : {
            closest: (selector: string) =>
              selector === 'details:not([open])' && closedFold.has(id) ? ({} as Element) : null,
          };
    expect(openSections(sections, find).map((s) => s.id)).toEqual([
      'fix-first',
      'mttr-by-cell',
      'gone',
    ]);
  });
});
