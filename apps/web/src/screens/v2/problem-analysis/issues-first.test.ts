// @vitest-environment node
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import type { PrintedTable } from '../../../ui/v2/domain/printed-table.js';
import { answerKey, testT } from '../printed-page/test-support.js';
import { problemAnalysisModel } from './adapter.js';
import { countRows, SHOWN } from './explore.js';
import { groupPeers, problemFixFirst, WHY_WHY_PATH } from './fix-first.js';
import type { ProblemAnalysisModel } from './model.js';
import { ProblemAnalysisView } from './View.js';

/** ADR 0072 (issue 886, ticket 6): Problem Analysis as verdict, Fix first, one chart with switches, All the numbers. */
const model = problemAnalysisModel(answerKey('a10-problems', 'a10-problems', 41), testT)!;
const draw = (m: ProblemAnalysisModel) =>
  renderToStaticMarkup(
    h(MemoryRouter, null, h(ProblemAnalysisView, { model: m, nav: [], title: 'Problem Analysis' })),
  );
const table = (rows: [string, string, string, string][]): PrintedTable => ({
  title: 'All problem groups',
  header: ['Problem group', 'Breakdowns', 'Hours', 'Machines'].map((label, at) => ({
    label,
    numeric: at > 0,
  })),
  rows: rows.map((row) => row.map((text) => ({ text, sort: text, chips: [] }))),
  chips: [],
});

describe('Fix first over the problem groups (ADR 0072 decision 6)', () => {
  it('holds every group against the average group: 3,060 h over 24 groups', () => {
    const read = groupPeers(model.groups)!;
    expect(read.peers).toHaveLength(24);
    expect(read.plant).toBeCloseTo(3060 / 24, 0);
  });

  it('on the 11 November plant, cards the three groups at 2× the average or more, biggest first', () => {
    expect(model.fixFirst.map((c) => [c.title, c.size, c.tag])).toEqual([
      ['Axis motor / drive / encoder / servo', '484.9 h', '3.8× the average group'],
      ['Machine accident / crash', '306.5 h', '2.4× the average group'],
      ['Home position / geometry / backlash', '296.3 h', '2.3× the average group'],
    ]);
    expect(model.fixFirst[0]!.sizeSub).toBe('104 breakdowns · 48 machines');
    expect(model.fixFirst.every((c) => c.action.href === WHY_WHY_PATH)).toBe(true);
  });

  it('names the repeat offender machines of that group as chips, from the repeats table', () => {
    expect(model.fixFirst[0]!.entities!.map((e) => e.id)).toEqual(['TC-5', 'TC-3', 'VC-8']);
    expect(model.fixFirst[2]!.entities).toEqual([]);
  });

  it('cards a group worse than each of its last 3 months when monthly history exists', () => {
    const groups = table([
      ['A', '10', '30', '3'],
      ['B', '10', '28', '3'],
      ['C', '10', '25', '3'],
    ]);
    const history = new Map([['C', [10, 12, 20]]]);
    const cards = problemFixFirst(groups, null, model.words.fix, history);
    expect(cards.map((c) => [c.title, c.tag, c.tone])).toEqual([
      ['C', 'Worse than its last 3 months', 'risk'],
    ]);
  });

  it('cards nothing when no group breaches, and the page says so in one line', () => {
    const even = table([
      ['A', '10', '30', '3'],
      ['B', '10', '28', '3'],
    ]);
    expect(problemFixFirst(even, null, model.words.fix)).toEqual([]);
    expect(problemFixFirst(null, null, model.words.fix)).toEqual([]);
    expect(draw({ ...model, fixFirst: [] })).toContain(model.words.fix.allNormal);
  });
});

describe('the one chart with switches', () => {
  it('counts breakdowns per group from the groups table, most first, every group', () => {
    const spec = model.countChart!;
    const breakdowns = model.groups!.rows.map((r) => Number(r[2]!.text));
    expect(spec.categories).toHaveLength(model.groups!.rows.length);
    expect(spec.series[0]!.values.reduce((a: number, b) => a + (b ?? 0), 0)).toBe(
      breakdowns.reduce((a, b) => a + b, 0),
    );
    expect(spec.categories[0]).toBe('Alarm / PLC / parameter / reset');
  });

  it('draws the first 16 groups and one rest row with every other breakdown', () => {
    const spec = model.countChart!;
    const rows = countRows(spec, 'Rest');
    expect(rows).toHaveLength(SHOWN + 1);
    const all = spec.series[0]!.values.reduce((a: number, b) => a + (b ?? 0), 0);
    expect(rows.reduce((a, r) => a + r.value, 0)).toBe(all);
  });

  it('offers Hours, Count and Often or long, Hours pressed', () => {
    const html = draw(model);
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Hours<\/button>/);
    expect(html).toContain('>Count</button>');
    expect(html).toContain('>Often or long</button>');
  });
});

describe('the page in its four layers', () => {
  const html = draw(model);
  const at = (text: string) => html.indexOf(text);

  it('puts the verdict, Fix first, the chart, then All the numbers, in that order', () => {
    const order = [
      at('v2-verdict'),
      at('>Fix first<'),
      at(`aria-label="${model.charts[0]!.spec.title}"`),
      at('<summary>All the numbers</summary>'),
    ];
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('keeps every figure and the groups, families and repeats tables inside All the numbers', () => {
    const fold = html.slice(at('<summary>All the numbers</summary>'));
    for (const figure of model.studied) expect(fold).toContain(figure.value);
    for (const title of ['All problem groups', 'Families of problems', 'Repeat offenders'])
      expect(fold).toContain(title);
  });

  it('leaves the cleaning tables to the Data checklist and points there with their counts (ADR 0071 decision 7)', () => {
    expect(html).not.toContain('>Entries the system could not place');
    expect(html).not.toContain('>Words not yet recognised<');
    expect(html).toContain('entries the system could not place (31)');
    expect(html).toContain('words not yet recognised (14)');
    expect(html).not.toContain('end of All the numbers');
    expect(html).toContain('href="/analytics/today/checklist"');
  });

  it('lights exactly the Fix-first groups in the Hours chart', () => {
    const chart = html.slice(html.indexOf('<ol class="v2-ranked"'), html.indexOf('</ol>'));
    const lit = [
      ...chart.matchAll(
        /<li class="v2-ranked-row"[^>]*data-lit=""[^>]*>.*?v2-ranked-label">(.*?)<\/span>/g,
      ),
    ].map((m) => m[1]);
    expect(lit).toEqual(model.fixFirst.map((card) => card.title));
    expect(lit).toHaveLength(3);
  });

  it('says the quick stops are not worth chasing first, from the engine figure', () => {
    expect(model.notFirst).toBe(
      'Not worth chasing first: Quick stops (30 min or less), 40.89% of breakdowns, but only 4.15% of hours.',
    );
  });
});
