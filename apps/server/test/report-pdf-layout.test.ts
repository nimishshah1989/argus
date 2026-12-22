import { describe, expect, it } from 'vitest';
import { chartSvg, type ReportChart } from '../src/modules/reports/report-chart.js';
import {
  renderReportHtml,
  reportPeriod,
  type ReportTable,
} from '../src/modules/reports/report-pdf.js';

/** Bug sweep 22 Dec: what the monthly and annual PDFs printed wrong. */
const months = [
  'Jan 26',
  'Feb 26',
  'Mar 26',
  'Apr 26',
  'May 26',
  'Jun 26',
  'Jul 26',
  'Aug 26',
  'Sep 26',
  'Oct 26',
  'Nov 26',
];
const chart: ReportChart = {
  id: 'ch-ry-month',
  type: 'bar',
  axes: { x: '', y: '', y1: '' },
  tickLabels: { x: [], y: [], y1: [] },
  labels: months,
  datasets: [{ label: 'Breakdowns', data: months.map(() => 3) }],
};

const html = (tables: ReportTable[]) =>
  renderReportHtml({
    tenant: { name: 'Plant', language: 'en' },
    screen: 'annual',
    asOf: '2026-12-23',
    value: { pages: [{ page: 'p', title: 't', kpis: [], tables, charts: [] }] } as never,
  });

const table = (title: string, header: string[], rows: string[][]): ReportTable => ({
  title,
  header,
  rows,
  rowCount: rows.length,
});

describe('the report PDF layout', () => {
  it('turns each slanted month label about its own point, not the corner of the chart', () => {
    const svg = chartSvg(chart);
    const turns = [
      ...svg.matchAll(/<text x="([\d.]+)" y="(\d+)"[^>]*transform="rotate\(-40 ([\d.]+) (\d+)\)"/g),
    ];
    expect(turns).toHaveLength(months.length);
    for (const [, x, y, cx, cy] of turns) expect([cx, cy]).toEqual([x, y]);
  });

  it('reads the annual period as the page does', () => {
    expect(reportPeriod('annual', '2026-12-23')).toBe('1 January to 23 December 2026');
  });

  it('sets a number column heading over its figures, and a dot cell with them', () => {
    const out = html([table('Machines added', ['Category', 'Start', 'Jan'], [['CNC', '14', '·']])]);
    expect(out).toContain('<th>Category</th><th class="num">Start</th><th class="num">Jan</th>');
  });

  it('prints a heading once for two tables under it, and says when one is empty', () => {
    const out = html([
      table('Preventive maintenance and long breakdowns', ['Month', 'PM hours'], [['Jan', '1.0']]),
      table('Preventive maintenance and long breakdowns', ['Date', 'Machine'], []),
    ]);
    expect(out.match(/Preventive maintenance and long breakdowns/g)).toHaveLength(1);
    expect(out).toContain('None in this period.');
  });
});
