// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import '../../i18n/index.js';
import { bdPmModel } from './bd-pm/adapter.js';
import { BdPmView } from './bd-pm/View.js';
import { categoryCellModel } from './category-cell/adapter.js';
import { CategoryCellView } from './category-cell/View.js';
import { mttrMtbfModel } from './mttr-mtbf/adapter.js';
import { MttrMtbfView } from './mttr-mtbf/View.js';
import type { PrintedPageModel } from './printed-page/page-model.js';
import { fixFinderModel } from './fix-finder/adapter.js';
import { FixFinderView } from './fix-finder/View.js';
import { dataChecklistFixture } from './data-checklist/fixture.js';
import { DataChecklistView } from './data-checklist/View.js';
import { cleanupOf } from './problem-analysis/cleanup.js';
import { problemAnalysisModel } from './problem-analysis/adapter.js';
import { ProblemAnalysisView } from './problem-analysis/View.js';
import { answerKey, realT, testT } from './printed-page/test-support.js';
import { realReply } from './figures/real-reply.js';
import { shiftKpisModel } from './shift-kpis/adapter.js';
import { ShiftKpisView } from './shift-kpis/View.js';

/**
 * The order of a screen's headings and table columns, as the live screen draws them from the engine's answer key. It
 * stands where the v1 gallery list (`analytics-order-data.ts`) stood for these screens: a restyle that reorders,
 * adds or drops a section or a column fails here. Problem Analysis's cleaning tables live on the Data checklist (ADR 0071
 * decision 7), so their order is pinned there.
 */
const nav = [{ id: 'm', label: 'Machines', icon: 'machines' as const, href: '/a', current: true }];

const outline = (markup: string): string[] =>
  [...markup.matchAll(/<(h1|h2|th)\b[^>]*>(.*?)<\/\1>/gs)]
    .map(
      (found) =>
        `${found[1]}: ${found[2]!
          .replace(/<[^>]+>/g, '')
          .replace(/ \(.*\)$/, '')
          .trim()}`,
    )
    .filter((line) => !line.endsWith(': '));

const draw = (view: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(MemoryRouter, {}, view));

describe('Problem Analysis draws its sections and columns in order', () => {
  const model = problemAnalysisModel(answerKey('a10-problems', 'a10-problems', 41), testT)!;
  const lines = outline(draw(createElement(ProblemAnalysisView, { model, nav, title: 'Title' })));

  it('puts the two charts and the what-if before the tables, the tables in the engine order, and no cleaning tables', () => {
    const sections = lines.filter((line) => line.startsWith('h2: ') && line !== 'h2: ');
    expect(sections.slice(-3)).toEqual([
      'h2: All problem groups',
      'h2: Families of problems',
      'h2: Repeat offenders',
    ]);
    expect(sections.indexOf('h2: Which problems cost the most?')).toBeLessThan(
      sections.indexOf('h2: All problem groups'),
    );
    // ADR 0071 decision 7: the three cleaning tables print on the Data checklist, not here.
    for (const moved of [
      'h2: Entries the system could not place',
      'h2: Words not yet recognised',
      'h2: Problem groups',
    ])
      expect(sections).not.toContain(moved);
  });

  it('draws the eight figures in the engine order', () => {
    const markup = draw(createElement(ProblemAnalysisView, { model, nav, title: 'Title' }));
    const at = [...model.studied, ...model.whatIf].map((figure) =>
      markup.indexOf(`aria-label="${figure.label}"`),
    );
    expect(at.every((place) => place > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('keeps each table’s columns in the engine order', () => {
    const columns = (after: string, before: string) =>
      lines.slice(lines.indexOf(after) + 1, lines.indexOf(before)).map((line) => line.slice(4));
    expect(columns('h2: All problem groups', 'h2: Families of problems')).toEqual([
      'Problem group',
      'Family',
      'Breakdowns',
      '% of breakdowns',
      'Hours',
      '% of hours',
      'Hrs each',
      'Machines',
      'Quick',
    ]);
  });
});

describe('the Data checklist draws Problem Analysis’s cleaning tables in order (ADR 0071 decision 7)', () => {
  const pa = problemAnalysisModel(answerKey('a10-problems', 'a10-problems', 41), testT)!;
  const model = { ...dataChecklistFixture, cleanup: cleanupOf(pa, testT)! };
  const lines = outline(draw(createElement(DataChecklistView, { model, nav, title: 'Title' })));
  const sections = lines.filter((line) => line.startsWith('h2: '));

  it('puts "Problem groups to tidy" after Records to fix and before Already trusted, its three tables in order', () => {
    const at = sections.indexOf('h2: Problem groups to tidy');
    expect(at).toBe(sections.indexOf('h2: Records to fix') + 1);
    expect(sections.slice(at, at + 5)).toEqual([
      'h2: Problem groups to tidy',
      'h2: Entries the system could not place',
      'h2: Words not yet recognised',
      'h2: Problem groups',
      'h2: Already trusted',
    ]);
  });

  it('keeps the cleaning tables’ columns in the engine order, the group editor’s columns last', () => {
    const columns = (after: string, before: string) =>
      lines
        .slice(lines.indexOf(after) + 1, lines.indexOf(before))
        .filter((line) => line.startsWith('th: '))
        .map((line) => line.slice(4));
    expect(
      columns('h2: Entries the system could not place', 'h2: Words not yet recognised'),
    ).toEqual(['Date', 'Machine', 'Problem', 'Action taken', 'Group', 'Accept']);
    expect(columns('h2: Problem groups', 'h2: Already trusted')).toEqual([
      'Order',
      'Keywords',
      'Remove',
    ]);
  });
});

describe('Fix Finder draws its table and filters in order', () => {
  const model = fixFinderModel(answerKey('fix-finder', 'fix-finder', 43), testT)!;
  const markup = draw(createElement(FixFinderView, { model, nav, title: 'Title' }));

  it('lists the case columns in the engine order', () => {
    expect(outline(markup).filter((line) => line.startsWith('th: '))).toEqual([
      'th: Match',
      'th: Date',
      'th: Machine',
      'th: Problem',
      'th: What was done',
      'th: Down',
      'th: Done by',
    ]);
  });

  it('offers the match filter as All, 100% match, Part match', () => {
    const at = ['>All<', '>100% match<', '>Part match<'].map((chip) => markup.indexOf(chip));
    expect(at.every((place) => place > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});

describe('Shift-calendar KPIs draws its four figures in order', () => {
  const model = shiftKpisModel(realReply(), realT)!;
  const lines = outline(
    draw(createElement(ShiftKpisView, { model, nav, title: 'Shift-calendar KPIs' })),
  );
  const sections = lines.filter((line) => line.startsWith('h2: '));

  it('has one page title and one heading per figure, the comparison first and the map last', () => {
    expect(lines.filter((line) => line.startsWith('h1: '))).toEqual(['h1: Shift-calendar KPIs']);
    const at = [
      'h2: Platform basis beside the working-hour basis',
      'h2: The shift split',
      'h2: Open breakdowns, aged in working hours',
      'h2: Breakdown map',
    ].map((heading) => sections.indexOf(heading));
    expect(at.every((place) => place >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('prints the comparison, the shift split and the backlog tables before the map’s charts and heat grids', () => {
    const columns = (after: string, before: string) =>
      lines.slice(lines.indexOf(after) + 1, lines.indexOf(before)).map((line) => line.slice(4));
    expect(
      columns('h2: Platform basis beside the working-hour basis', 'h2: The shift split'),
    ).toEqual(expect.arrayContaining(['Measure', 'Platform basis', 'Working-hour basis']));
    expect(columns('h2: The shift split', 'h2: Open breakdowns, aged in working hours')).toEqual(
      expect.arrayContaining(['Shift', 'Breakdowns', 'BD hours', 'MTTR', 'MTBF', 'Availability']),
    );
    const grids = lines
      .slice(lines.indexOf('h2: Breakdown map'))
      .filter((line) => line.startsWith('th: Machine'));
    expect(grids).toEqual(['th: Machine']);
  });
});

/**
 * BD % and PM split, Category and cell, and MTTR and MTBF, where the v1 gallery list stood for them: the page title, the
 * charts each with "Show the numbers", then the tables, then (v1's last item) the rows behind the page, now a page action
 * at the top. Tables moving above the charts, or a chart losing its numbers, fails here.
 */
describe.each([
  ['BD % and PM split', bdPmModel, BdPmView, 2],
  ['Category and cell', categoryCellModel, CategoryCellView, 8],
  ['MTTR and MTBF', mttrMtbfModel, MttrMtbfView, 7],
] as const)('%s draws its parts in order', (_name, build, View, charts) => {
  const model = build(realReply(), realT) as PrintedPageModel;
  const markup = draw(createElement(View, { model, nav, title: 'Title' }));
  const at = (needle: string) => markup.indexOf(needle.replaceAll('&', '&amp;'));

  it('opens with the title, then the rows behind the page, then the charts', () => {
    expect(at('<h1')).toBeGreaterThan(0);
    expect(at('See the rows')).toBeGreaterThan(at('<h1'));
    expect(at(`aria-label="${model.charts[0]!.spec.title}"`)).toBeGreaterThan(at('See the rows'));
  });

  it('gives every chart its own "Show the numbers", all before the first table', () => {
    const summaries = [...markup.matchAll(/<summary[^>]*>Show the numbers<\/summary>/g)];
    expect(model.charts).toHaveLength(charts);
    expect(summaries).toHaveLength(charts);
    const firstTable = at(`aria-label="${model.tables[0]!.title}"`);
    expect(firstTable).toBeGreaterThan(0);
    expect(summaries.at(-1)!.index).toBeLessThan(firstTable);
  });

  it('prints the tables in the engine order after the charts', () => {
    const places = model.tables.map((table) => at(`aria-label="${table.title}"`));
    expect(places.every((place) => place > 0)).toBe(true);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
  });
});
