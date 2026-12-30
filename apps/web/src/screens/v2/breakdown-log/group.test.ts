// @vitest-environment node
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { BreakdownLogView } from './View.js';
import { testT } from '../printed-page/test-support.js';
import { logFromFigures, logOf, otherGroups } from './live.js';
import { EMPTY_QUERY } from './model.js';
import { workbookLog } from './source.js';

const cells = (sr: string, machine: string) => [
  '👁',
  sr,
  'BD-0900',
  '10-11-2026',
  '1',
  machine,
  'Pump trip',
  'Person 1',
  '1.5',
  'E',
];
/** The workbook's log with two other categories beside it, as the engine sends them (ADR 0213). */
const reply = (() => {
  const figure = workbookLog.figures[0]!;
  const value = figure.value as { extra: Record<string, unknown> };
  const other = {
    groups: ['DG', 'Utilities'],
    rows: [cells('2', 'COMP-1'), cells('1', 'DG-1'), cells('1', 'COMP-2')],
    rowTicketIds: ['t-u2', 't-d1', 't-u1'],
    group: ['Utilities', 'DG', 'Utilities'],
    detail: [{}, {}, {}],
  };
  return {
    ...workbookLog,
    figures: [{ ...figure, value: { ...value, extra: { ...value.extra, other } } }],
  } as typeof workbookLog;
})();

/** Bhaven's review row 57: each machine category's breakdowns on their own, never mixed. */
describe('the Breakdown log by machine category', () => {
  it('names the other categories and shows CNC unless one is chosen', () => {
    expect(otherGroups(reply)).toEqual(['DG', 'Utilities']);
    expect(otherGroups(workbookLog)).toEqual([]);
    expect(logOf(reply, {}, testT)!.rows.length).toBeGreaterThan(1000);
  });

  it("shows one category's rows only, with their own tickets", () => {
    const utilities = logOf(reply, { group: 'Utilities' }, testT)!;
    expect(utilities.rows.map((r) => r[5])).toEqual(['COMP-1', 'COMP-2']);
    expect(utilities.ticketIds).toEqual(['t-u2', 't-u1']);
    expect(logOf(reply, { group: 'Robot' }, testT)).toBeNull();
    const model = logFromFigures(reply, { ...EMPTY_QUERY, group: 'DG' }, testT)!;
    expect(model.groups).toEqual(['DG', 'Utilities']);
    expect(model.count).toBe(1);
  });

  it('draws the choice between the verdict and the table, the chosen category pressed', () => {
    const model = logFromFigures(reply, { ...EMPTY_QUERY, group: 'Utilities' }, testT)!;
    const markup = renderToStaticMarkup(
      h(
        QueryClientProvider,
        { client: new QueryClient() },
        h(
          MemoryRouter,
          null,
          h(BreakdownLogView, {
            model,
            nav: [],
            title: 'Breakdown log',
            onQuery: () => {},
            sheets: [],
          }),
        ),
      ),
    );
    expect(markup).toContain('aria-label="Machine category"');
    expect(markup).toMatch(/aria-pressed="true"[^>]*>Utilities</);
    // Right over the table, as the old log's tabs were (Bhaven's video, 30 Dec).
    expect(markup.indexOf('Machine category')).toBeGreaterThan(markup.indexOf('v2-verdict'));
    expect(markup.indexOf('Machine category')).toBeLessThan(markup.indexOf('<table'));
  });
});
