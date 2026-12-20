// @vitest-environment node
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { ENGINE_DATA } from '../../../../../../packages/domain/test/answer-key/fixture.js';
import '../../../i18n/index.js';
import { realReply } from '../figures/real-reply.js';
import { registersModel } from '../machines-register/adapter.js';
import { RegistersView } from '../machines-register/View.js';
import { explorerModel } from '../mttr-mtbf/explorer.js';
import { ExplorerView } from '../mttr-mtbf/ExplorerView.js';
import { realT } from '../printed-page/test-support.js';
import { problemAnalysisModel } from '../problem-analysis/adapter.js';
import { ProblemAnalysisView } from '../problem-analysis/View.js';
import type { Translate } from '../figures/read.js';
import { movedFacts } from './live.js';
import type { PlantMachine } from './model.js';
import { movedModel } from './moved.js';

/**
 * ADR 0078: what sat in Today's closed "All the numbers" is drawn on the question page it answers, inside that page's
 * own "All the numbers": Where the time goes on the Breakdown explorer; Machine data, failing faster, the two pictures
 * and the machines table on the Machines register; the costliest problems on Problem Analysis.
 */
const t = realT as unknown as Translate;
const real = realReply();
const machines: PlantMachine[] = ENGINE_DATA.machines.map((m) => ({
  id: m.id,
  code: m.code,
  category: m.category ?? null,
  cell: m.cell ?? null,
}));
const moved = movedModel({ reply: real, machines }, t);
const nav = [{ id: 'q', label: 'Q', icon: 'machines' as const, href: '/a', current: true }];
const draw = (at: string, view: ReactElement) =>
  renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [at] }, view));
/** The markup after a page's "All the numbers" summary: what that fold holds. */
const fold = (markup: string) => {
  const at = markup.indexOf('<summary>All the numbers');
  expect(at).toBeGreaterThan(0);
  return markup.slice(at);
};
const KPI = /class="v2-card v2-kpi[ "]/g;

describe('Where the time goes, on the Breakdown explorer', () => {
  const page = (model: ReturnType<typeof explorerModel>) =>
    draw(
      '/analytics/breakdowns?screen=a3-mttr-mtbf',
      createElement(ExplorerView, { model: model!, nav, title: 'MTTR and MTBF' }),
    );

  it('carries the two cards left after the averages and the downtime saved went to Today, each with what it covers', () => {
    const model = explorerModel(real, realT, moved)!;
    expect(model.time?.title).toBe('Where the time goes');
    // Bhaven's review rows 8 and 9 moved the three averages and the no-downtime hours to Today; each shows once.
    expect(model.time?.kpis.map((k) => k.id.replace('dashboard.', ''))).toEqual([
      'pm-hours',
      'plant-events',
    ]);
    expect(model.time?.kpis.every((k) => k.meaning.length > 0)).toBe(true);
  });

  it('draws them last inside All the numbers, and draws nothing of them without the moved figures', () => {
    const withMoved = page(explorerModel(real, realT, moved));
    const inside = fold(withMoved);
    expect(inside).toContain('aria-label="Where the time goes"');
    expect(inside).toContain('aria-label="PM hours"');
    expect(withMoved.slice(0, withMoved.indexOf('<summary>All the numbers'))).not.toContain(
      'Where the time goes',
    );
    expect(page(explorerModel(real, realT))).not.toContain('Where the time goes');
  });
});

describe('the plant-wide figures, on the Machines register', () => {
  const model = registersModel(real, t, moved)!;
  const markup = draw(
    // The register's breakdown view, opened from Park for later (Bhaven's review row 25).
    '/analytics/machines?screen=registers&show=breakdowns',
    createElement(RegistersView, { model, nav, title: 'Machines register' }),
  );

  it('draws Machine data, failing faster, both pictures and the machines table inside All the numbers, in Today’s order', () => {
    const inside = fold(markup);
    const order = [
      'aria-label="Machine data"',
      '>Failing faster than before<',
      '>Breakdowns against downtime<',
      '>Machine expansion timeline<',
      '>Machines by downtime<',
    ].map((needle) => inside.indexOf(needle));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('keeps the six machine counts with their change, rows and register links', () => {
    expect(model.plant?.fleet?.kpis).toHaveLength(6);
    const inside = fold(markup);
    const counts = inside.slice(inside.indexOf('aria-label="Machine data"'));
    expect(counts.match(/>Open register</g)).toHaveLength(5);
    expect(counts).toContain('aria-label="Total machines"');
  });

  it('prints every machine of the bubble chart by its code, and leaves the part out when not read', () => {
    expect(model.plant?.machines?.rows).toHaveLength(117);
    expect(registersModel(real, t)?.plant).toBeUndefined();
  });
});

describe('the costliest problems, on Problem Analysis', () => {
  const prior: FiguresReply = {
    ...real,
    figures: real.figures.map((f) =>
      f.key === 'dashboard.costliest-problems'
        ? { ...f, value: { ...(f.value as object), totalHours: 2960.1 } }
        : f,
    ) as FiguresReply['figures'],
  };
  const withChange = movedModel({ reply: real, prior, machines }, t);
  const model = problemAnalysisModel(real, realT, withChange)!;
  const markup = draw(
    '/analytics/breakdowns?screen=a10-problems',
    createElement(ProblemAnalysisView, { model, nav, title: 'Problem Analysis' }),
  );

  it('keeps the 30-day change of their hours and the rows behind them, without a link to the page itself', () => {
    expect(model.costliest?.sub).toBe(
      'Total downtime: 3,060.1 hours · +100.0 hrs added in 30 days',
    );
    expect(model.costliest?.link).toBeNull();
    expect(model.costliest?.drill).toBeDefined();
  });

  it('draws them as ranked bars inside All the numbers, after the figures', () => {
    const inside = fold(markup);
    expect(inside).toContain('>Problems costing the most downtime<');
    expect(inside).toContain('+100.0 hrs added in 30 days');
    expect(markup).not.toContain('View Problem Analysis');
    expect(inside.indexOf('>Problems costing the most downtime<')).toBeGreaterThan(
      inside.search(KPI),
    );
  });

  it('leaves them out when the moved figures were not read', () => {
    expect(problemAnalysisModel(real, realT)?.costliest).toBeUndefined();
  });
});

describe('movedFacts', () => {
  it('keeps the reply and leaves out the change and the codes when neither read can be done', async () => {
    const facts = await movedFacts(undefined, real);
    expect(facts).toEqual({ reply: real, machines: null });
  });

  it('leaves out failing faster, the pictures and the machines table when the machine list could not be read', async () => {
    const model = movedModel(await movedFacts(undefined, real), t);
    expect(model.warning).toBeNull();
    expect(model.charts).toEqual([]);
    expect(model.machines).toBeNull();
  });
});
