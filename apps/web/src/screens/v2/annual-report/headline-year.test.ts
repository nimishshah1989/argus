// @vitest-environment node
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { answerKey, realT } from '../printed-page/test-support.js';
import { annualReportModel, FIGURE } from './adapter.js';

/**
 * Bhaven's review row 17 (ADR 0228): the month chart may run over every recorded year (ADR 0064), but the headline
 * counts the report year only. A month of the year before drawn ahead of January must not join the year's total.
 */
type Chart = { labels: string[]; datasets: { data: (number | null)[] }[] };

function withEarlierMonth(): ReturnType<typeof answerKey> {
  const reply = structuredClone(answerKey('annual-report', FIGURE, 42));
  const figure = reply.figures.find((f) => f.key === FIGURE)!;
  const chart = (figure.value as { pages: { charts: Chart[] }[] }).pages[0]!.charts[0]!;
  chart.labels.unshift('Dec 25');
  for (const set of chart.datasets) set.data.unshift(500);
  return reply;
}

const headline = (reply: ReturnType<typeof answerKey>) =>
  annualReportModel(reply, realT)!
    .verdict.headline.map((s) => s.text)
    .join('');

describe('the annual headline counts its own year (row 17)', () => {
  it('leaves out a month of the year before that the chart draws', () => {
    expect(headline(withEarlierMonth())).toBe(headline(answerKey('annual-report', FIGURE, 42)));
    expect(headline(withEarlierMonth())).toMatch(/1,?279/);
  });
});
