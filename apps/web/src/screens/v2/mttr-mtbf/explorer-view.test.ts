// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { realReply } from '../figures/real-reply.js';
import { realT } from '../printed-page/test-support.js';
import { explorerModel } from './explorer.js';
import { ExplorerView } from './ExplorerView.js';
import type { Preset } from './model.js';

const model = explorerModel(realReply(), realT)!;
const nav = [{ id: 'm', label: 'Machines', icon: 'machines' as const, href: '/a', current: true }];
const draw = (preset?: Preset, at = '/analytics/breakdowns?screen=a3-mttr-mtbf') =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [at] },
      createElement(ExplorerView, {
        model,
        nav,
        title: 'MTTR and MTBF',
        ...(preset ? { preset } : {}),
      }),
    ),
  );
/** The pressed switches of the chart: the ones before All the numbers (its tables have chips of their own). */
const pressed = (markup: string) =>
  [
    ...markup
      .slice(0, markup.indexOf('<summary>All the numbers'))
      .matchAll(/aria-pressed="true"[^>]*>([^<]+)</g),
  ].map((m) => m[1]);

describe('the Breakdown explorer page (ADR 0072 layers, wireframe S09)', () => {
  const markup = draw();
  const at = (needle: string) => markup.indexOf(needle);

  it('draws the four layers in order: verdict, Fix first, the switched chart, All the numbers closed', () => {
    const layers = [
      at('A breakdown takes'),
      at('>Fix first<'),
      at('aria-label="MTTR by cell"'),
      at('<summary>All the numbers'),
    ];
    expect(layers.every((place) => place > 0)).toBe(true);
    expect([...layers].sort((a, b) => a - b)).toEqual(layers);
    expect(markup).not.toMatch(/<details[^>]* open/);
  });

  it('draws three cards with one real link each', () => {
    expect(markup.match(/v2-fix-card"/g)).toHaveLength(3);
    expect(markup).toContain(
      'href="/analytics/breakdowns?screen=a3-mttr-mtbf&amp;drawer=cell:Cell%201"',
    );
  });

  it('opens on MTTR by cell, ranked; each merged route opens on its own switches', () => {
    // The old MTTR page's four views (Bhaven row 61) sit above the verdict and open on By category.
    expect(pressed(markup)).toEqual(['By category', 'MTTR', 'Cell', 'Ranking']);
    expect(pressed(draw('bd-pm'))).toEqual(['BD %', 'Cell', 'Ranking']);
    expect(pressed(draw('category-cell'))).toEqual(['All', 'BD hours', 'Category', 'Ranking']);
    expect(pressed(draw('shift-kpis'))).toEqual(['BD hours', 'Shift', 'Ranking']);
  });

  it('lets the URL win over the preset, and draws the by-month heat grid', () => {
    const month = draw(
      'bd-pm',
      '/analytics/breakdowns?screen=a1-bd-pm&measure=mtbf&by=age&view=month',
    );
    expect(pressed(month)).toEqual(['MTBF', 'Age band', 'By month']);
    expect(month).toContain('data-heat="matrix"');
  });

  it('keeps every table and chart of the four pages under All the numbers (scope never shrinks)', () => {
    const { mttr, bd, cc, shift } = model.numbers;
    const titles = [
      ...[mttr, bd, cc].flatMap((page) => [
        ...(page?.tables ?? []).map((t) => t.title),
        ...(page?.charts ?? []).map((c) => c.spec.title),
      ]),
      ...(shift?.sections ?? []).flatMap((s) => [
        ...s.tables.map((t) => t.title),
        ...s.heat.map((h) => h.title),
        ...s.charts.map((c) => c.spec.title),
      ]),
    ];
    expect(titles.length).toBeGreaterThan(40);
    const after = markup.slice(at('<summary>All the numbers'));
    const escape = (s: string) => s.replaceAll('&', '&amp;');
    for (const title of titles) expect(after, title).toContain(escape(title));
    for (const figure of bd?.figures ?? [])
      expect(after, figure.label).toContain(escape(figure.label));
  });
});

describe('a route whose own page the engine has not computed (the explorer is drawn from all four)', () => {
  it('says "not computed" under its old title instead of an explorer missing its page', () => {
    const missing = { ...model, numbers: { ...model.numbers, shift: null } };
    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/analytics/breakdowns?screen=shift-kpis'] },
        createElement(ExplorerView, {
          model: missing,
          nav,
          title: 'Shift KPIs',
          preset: 'shift-kpis',
        }),
      ),
    );
    expect(markup).toContain('data-state="not-computed"');
    expect(markup).not.toContain('>Fix first<');
    // The other routes still draw the explorer from what is there.
    expect(draw('bd-pm')).toContain('>Fix first<');
  });
});
