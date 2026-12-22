// @vitest-environment node
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { answerKey, realT } from '../printed-page/test-support.js';
import { annualReportModel, FIGURE } from './adapter.js';
import { AnnualReportView } from './View.js';

/** The machines chart's top five and its tail under "Show" share columns and one scale, so their bars line up. */
const reply = answerKey('annual-report', FIGURE, 42);
const html = renderToStaticMarkup(
  h(
    QueryClientProvider,
    { client: new QueryClient() },
    h(
      MemoryRouter,
      null,
      h(AnnualReportView, { model: annualReportModel(reply, realT)!, nav: [], title: 'Annual' }),
    ),
  ),
);
const machines = html.slice(html.indexOf('data-section="machines-chart"'));
const chart = machines.slice(0, machines.indexOf('data-section="', 1));
const lists = chart.split('<ol ').slice(1);
const widths = (list: string): number[] =>
  [...list.matchAll(/style="width:([\d.]+)%"/g)].map((m) => Number(m[1]));

describe('S24 machines chart: the tail lines up with the top five', () => {
  it('draws two lists, both with the even columns', () => {
    expect(lists).toHaveLength(2);
    for (const list of lists) expect(list).toMatch(/^[^>]*data-even=""/);
  });

  it('scales the tail against the costliest machine, not against its own longest bar', () => {
    const [top, tail] = lists.map(widths);
    expect(top![0]).toBe(100);
    expect(Math.max(...tail!)).toBeLessThan(100);
    expect(Math.max(...tail!)).toBeLessThanOrEqual(Math.min(...top!));
  });
});
