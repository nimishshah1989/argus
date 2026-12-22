// @vitest-environment node
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HeatMatrix, type HeatCell, type HeatMatrixData } from './heat-matrix.js';

/**
 * The demo tester (22 Dec): the Monthly report's day-by-day calendar lost its Tuesday and Sunday columns because no
 * day in them had downtime. A calendar keeps every weekday, and never turns into row totals; other grids still trim.
 */
const words = { low: 'Fewer hours', high: 'More hours' };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const blank: HeatCell = { text: '0', level: null, name: '' };
const hot: HeatCell = { text: '2', level: 3, name: 'hot' };
/** Two weeks where only Monday and Wednesday had downtime. */
const grid = (calendar: boolean): HeatMatrixData => ({
  id: 'cal',
  title: 'Day by day',
  header: { first: 'Day', cells: DAYS, plain: [] },
  rows: [1, 8].map((first) => ({
    head: `${first}–${first + 6}`,
    cells: DAYS.map((_, at) => (at === 0 || at === 2 ? hot : blank)),
    plain: [],
  })),
  ...(calendar ? { calendar: true } : {}),
});
const columns = (html: string) => (html.match(/<th scope="col">/g) ?? []).length - 1;

describe('a calendar keeps every weekday (demo tester, 22 Dec)', () => {
  it('draws all seven weekday columns, empty ones included', () => {
    const html = renderToStaticMarkup(h(HeatMatrix, { matrix: grid(true), words }));
    expect(columns(html)).toBe(7);
    for (const day of DAYS) expect(html).toContain(`>${day}</th>`);
  });

  it('a grid that is not a calendar still drops its empty columns', () => {
    const html = renderToStaticMarkup(h(HeatMatrix, { matrix: grid(false), words }));
    expect(html).not.toContain('>Tue</th>');
  });
});
