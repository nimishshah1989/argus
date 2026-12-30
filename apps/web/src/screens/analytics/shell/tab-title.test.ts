import { describe, expect, it } from 'vitest';
import { tabWords, titleFor } from './tab-title.js';

describe('a page is called what its tab calls it (Nimish, 30 Dec 2026)', () => {
  it.each([
    ['/analytics/breakdowns', '?screen=a2-category-cell', 'review.explorer.item.category'],
    ['/analytics/breakdowns', '?screen=a2-category-cell&part=cell', 'review.explorer.item.cell'],
    ['/analytics/breakdowns', '?screen=a3-mttr-mtbf', 'review.explorer.item.mttr'],
    ['/analytics/machines', '?screen=a8-age', 'review.explorer.item.age'],
    ['/analytics/breakdowns', '?screen=shift-kpis&drawer=figure:x', 'review.explorer.item.shift'],
    ['/analytics/machines', '?screen=cell-change-log', 'ashell.tab.cellMoves'],
    ['/analytics/pm', '', 'ashell.tab.plannedWork'],
  ])('%s%s takes its tab words', (path, search, key) => {
    expect(tabWords(path, search)).toBe(key);
  });

  it.each([
    ['/analytics/today', ''],
    ['/analytics/today/action-center', ''],
    ['/analytics/machines/TC-06', ''],
    ['/spares', ''],
    ['/desk/mine', ''],
    ['/analytics/breakdowns', '?screen=fix-finder'],
    ['/analytics/machines', '?screen=registers'],
  ])(
    "%s%s keeps its own title (no tab row, a page under a tab, or another screen at a tab's address)",
    (path, search) => {
      expect(tabWords(path, search)).toBeNull();
    },
  );

  it('keeps a title that already says the tab words', () => {
    expect(titleFor('Monthly report', 'Monthly')).toBe('Monthly report');
    expect(titleFor('Energy Heatmap', 'Energy')).toBe('Energy Heatmap');
    expect(titleFor('Cell change log', 'Cell moves')).toBe('Cell moves');
    expect(titleFor('Dashboard', null)).toBe('Dashboard');
  });
});
