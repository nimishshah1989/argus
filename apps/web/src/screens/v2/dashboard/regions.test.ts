// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import { ENGINE_DATA } from '../../../../../../packages/domain/test/answer-key/fixture.js';
import '../../../i18n/index.js';
import type { Translate } from '../figures/read.js';
import { realReply } from '../figures/real-reply.js';
import type { TFunction } from 'i18next';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { registersModel } from '../machines-register/adapter.js';
import { RegistersView } from '../machines-register/View.js';
import { explorerModel } from '../mttr-mtbf/explorer.js';
import { ExplorerView } from '../mttr-mtbf/ExplorerView.js';
import { problemAnalysisModel } from '../problem-analysis/adapter.js';
import { ProblemAnalysisView } from '../problem-analysis/View.js';
import { dashboardModel } from './adapter.js';
import type { PlantMachine } from './model.js';
import { movedModel } from './moved.js';
import { DashboardView } from './View.js';

/**
 * The real-server e2e (`e2e/analytics.spec.ts`, "a head lands on Today") finds every Dashboard figure by a region named
 * with its label (`getByRole('region', { name, exact: true })`), on the page the spec's HOME map says it shows on
 * (ADR 0078: Today keeps the headline, the rest moved to their question pages). This mirrors that loop without a
 * browser: the names and pages are read from the spec itself, so the pages and the spec cannot drift apart unseen.
 */
const t: Translate = (key, values = {}) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{\{?(\w+)\}?\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : whole,
  );

/** `'dashboard.x': 'Label',` lines of the spec's LABEL map. */
function specLabels(): Record<string, string> {
  const spec = readFileSync(new URL('../../../../e2e/analytics.spec.ts', import.meta.url), 'utf8');
  const block = /const LABEL: Record<string, string> = \{([\s\S]*?)\n\};/.exec(spec)?.[1] ?? '';
  return Object.fromEntries(
    [...block.matchAll(/'(dashboard\.[\w-]+)':\s*'([^']+)'/g)].map((m) => [m[1]!, m[2]!]),
  );
}

/** `'dashboard.x': 'page',` lines of the spec's HOME map: the page each figure shows on (ADR 0078). */
function specHomes(): Record<string, string> {
  const spec = readFileSync(new URL('../../../../e2e/analytics.spec.ts', import.meta.url), 'utf8');
  const block = /const HOME: Record<string, Home> = \{([\s\S]*?)\n\};/.exec(spec)?.[1] ?? '';
  return Object.fromEntries(
    [...block.matchAll(/'(dashboard\.[\w-]+)':\s*'(\w+)'/g)].map((m) => [m[1]!, m[2]!]),
  );
}

/** The names of the regions on the page: a section's `aria-label`, or the heading a section is labelled by. */
function regionNames(markup: string): string[] {
  const headings = new Map(
    [...markup.matchAll(/<h2[^>]*id="([^"]+)"[^>]*>(.*?)<\/h2>/g)].map((h) => [h[1]!, h[2]!]),
  );
  const unescape = (text: string) =>
    text
      .replace(/&amp;/g, '&')
      .replace(/&#x27;/g, "'")
      .replace(/&quot;/g, '"');
  return [...markup.matchAll(/<section\b([^>]*)>/g)].flatMap((s) => {
    const label = /aria-label="([^"]*)"/.exec(s[1]!)?.[1];
    const by = /aria-labelledby="([^"]*)"/.exec(s[1]!)?.[1];
    const name = label ?? (by ? headings.get(by) : undefined);
    return name === undefined ? [] : [unescape(name)];
  });
}

/** The four pages the twenty figures show on (ADR 0078), each drawn whole from the engine's own reply. */
function pagesOf(reply: FiguresReply, machines: PlantMachine[], open: boolean) {
  const nav = [{ id: 'q', label: 'Q', icon: 'today' as const, href: '/a', current: true }];
  const draw = (path: string, view: ReturnType<typeof createElement>) =>
    renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, view));
  const today = dashboardModel(
    {
      reply,
      open: open ? { tickets: [], now: '2026-11-11T09:00:00.000Z' } : null,
      board: null,
      machines,
    },
    t,
  );
  const moved = movedModel({ reply, machines }, t);
  const registers = registersModel(reply, t, moved);
  const explorer = explorerModel(reply, t as unknown as TFunction, moved);
  const problems = problemAnalysisModel(reply, t as unknown as TFunction, moved);
  return {
    today: draw(
      '/analytics/today',
      createElement(DashboardView, { model: today, nav, title: 'Dashboard' }),
    ),
    registers: registers
      ? draw(
          // The plant-wide figures sit on the register's breakdown view (Bhaven's review row 25).
          '/analytics/machines?screen=registers&show=breakdowns',
          createElement(RegistersView, { model: registers, nav, title: 'Machines' }),
        )
      : '',
    explorer: explorer
      ? draw(
          '/analytics/breakdowns?screen=a3-mttr-mtbf',
          createElement(ExplorerView, { model: explorer, nav, title: 'MTTR and MTBF' }),
        )
      : '',
    problems: problems
      ? draw(
          '/analytics/breakdowns?screen=a10-problems',
          createElement(ProblemAnalysisView, { model: problems, nav, title: 'Problem Analysis' }),
        )
      : '',
  };
}

describe('every Dashboard figure has the region the e2e looks for, on the page it moved to (ADR 0078)', () => {
  const real = realReply();
  const machines: PlantMachine[] = ENGINE_DATA.machines.map((m) => ({
    id: m.id,
    code: m.code,
    category: m.category ?? null,
    cell: m.cell ?? null,
  }));
  const pages = pagesOf(real, machines, true);
  const names = Object.fromEntries(
    Object.entries(pages).map(([page, markup]) => [page, regionNames(markup)]),
  ) as Record<keyof typeof pages, string[]>;
  const labels = specLabels();
  const homes = specHomes();
  // Today's drill-downs (Bhaven's review row 18) are pages behind the tiles, not regions of their own.
  const drills = new Set(['dashboard.drills', 'dashboard.drills-free']);
  const dashboard = real.figures
    .filter((f) => f.screen === 'dashboard' && !drills.has(f.key))
    .map((f) => f.key);

  it('names all 20 Dashboard figures in the spec, none missing and none extra, each with its page', () => {
    expect(Object.keys(labels).sort()).toEqual([...dashboard].sort());
    // The spec gives the drill-down keys a home too (`drill`); they draw no card, so they are left out here.
    expect(
      Object.keys(homes)
        .filter((key) => !drills.has(key))
        .sort(),
    ).toEqual([...dashboard].sort());
  });

  it.each(dashboard)(
    '%s is a region named as the spec names it, once, on the page the spec says',
    (key) => {
      const home = homes[key]!;
      for (const [page, found] of Object.entries(names)) {
        const matching = found.filter((name) => name === labels[key]);
        expect(
          matching,
          `${key} on ${page}: "${labels[key]}" among ${JSON.stringify(found)}`,
        ).toHaveLength(page === home ? 1 : 0);
      }
    },
  );

  it("keeps both pictures' region names when they have nothing to draw or are not computed", () => {
    for (const change of [{ value: null }, { status: 'not_computed' as const, value: null }]) {
      const reply = {
        ...real,
        figures: real.figures.map((f) =>
          f.screen === 'dashboard' && /bubble|expansion/.test(f.key) ? { ...f, ...change } : f,
        ),
      } as typeof real;
      const out = pagesOf(reply, machines, false).registers;
      for (const key of ['dashboard.bubble-chart', 'dashboard.expansion-timeline'])
        expect(regionNames(out)).toContain(labels[key]);
    }
  });
});
