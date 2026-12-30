// @vitest-environment node
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { testT } from '../printed-page/test-support.js';
import { GroupChoice } from './GroupChoice.js';
import { logOf, typeCounts, typesInLog } from './live.js';
import { ALL_GROUPS } from './model.js';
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

/**
 * Bhaven's video, 30 Dec: the old log held a band saw, ITL-01 and stabilisers beside the CNC machines. The engine marks
 * those rows with their machine type; the log's CNC tab leaves them out and their own type's tab holds them.
 */
const reply = (() => {
  const figure = workbookLog.figures[0]!;
  const value = figure.value as {
    extra: { rows: Record<string, unknown>[] } & Record<string, unknown>;
  };
  const rows = value.extra.rows.map((row, i) =>
    i === 0 || i === 2
      ? { ...row, group: 'Conventional' }
      : i === 1
        ? { ...row, group: 'Utility' }
        : row,
  );
  const other = {
    groups: ['Conventional'],
    rows: [cells('1', 'BS-05')],
    rowTicketIds: ['t-c1'],
    group: ['Conventional'],
    detail: [{}],
  };
  return {
    ...workbookLog,
    figures: [{ ...figure, value: { ...value, extra: { ...value.extra, rows, other } } }],
  } as typeof workbookLog;
})();

const production = logOf(workbookLog, {}, testT)!;

describe('the Breakdown log by machine type', () => {
  it('keeps old rows on non-CNC machines out of the CNC tab', () => {
    const cnc = logOf(reply, {}, testT)!;
    expect(cnc.rows).toHaveLength(production.rows.length - 3);
    expect(cnc.rows).not.toContainEqual(production.rows[0]);
    expect(cnc.ticketIds).toEqual(production.ticketIds.slice(3));
  });

  it("puts a type's old rows after its app breakdowns, with their own tickets", () => {
    const conventional = logOf(reply, { group: 'Conventional' }, testT)!;
    expect(conventional.rows.map((row) => row[5])).toEqual([
      'BS-05',
      production.rows[0]![5],
      production.rows[2]![5],
    ]);
    expect(conventional.ticketIds).toEqual([
      't-c1',
      production.ticketIds[0],
      production.ticketIds[2],
    ]);
    expect(logOf(reply, { group: 'Utility' }, testT)!.rows).toEqual([production.rows[1]]);
  });

  it('shows every row under All, and the types add up to All', () => {
    const all = logOf(reply, { group: ALL_GROUPS }, testT)!;
    expect(all.rows).toHaveLength(production.rows.length + 1);
    const counts = typeCounts(reply, testT);
    expect(counts).toEqual({
      '': production.rows.length - 3,
      Conventional: 3,
      Utility: 1,
      [ALL_GROUPS]: production.rows.length + 1,
    });
    expect(typesInLog(reply, testT)).toEqual(['Conventional', 'Utility']);
  });

  it('reads a saved copy without types as all CNC', () => {
    expect(logOf(workbookLog, {}, testT)!.rows).toHaveLength(production.rows.length);
    expect(typeCounts(workbookLog, testT)).toEqual({
      '': production.rows.length,
      [ALL_GROUPS]: production.rows.length,
    });
  });

  it('names each tab with its count, All first and CNC pressed by default', () => {
    const markup = renderToStaticMarkup(
      h(GroupChoice, {
        groups: ['Conventional'],
        value: undefined,
        onQuery: () => {},
        counts: { '': 1603, Conventional: 19, [ALL_GROUPS]: 1622 },
      }),
    );
    expect(markup.indexOf('All · 1,622')).toBeLessThan(markup.indexOf('CNC · 1,603'));
    expect(markup).toMatch(/aria-pressed="true"[^>]*>CNC · 1,603</);
    expect(markup).toContain('Conventional · 19');
  });
});
