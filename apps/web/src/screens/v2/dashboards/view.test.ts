// @vitest-environment node
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { Dashboard, DashboardsReply } from '@uptimo/shared';
import { DEFAULT_DASHBOARDS, visibleItems } from '@uptimo/domain/widgets';
import '../../../i18n/index.js';
import { realReply } from '../figures/real-reply.js';
import { catalogueFor } from './Catalogue.js';
import { choicesOf } from './choices.js';
import { addCard } from './layout.js';
import { dashboardToShow, keyOf, type DashboardsModel } from './model.js';
import type { DashboardActions } from './use-board.js';
import { DashboardsView } from './View.js';

const reply = realReply();
const never = () => Promise.reject(new Error('not in this test'));
const actions: DashboardActions = {
  create: never,
  save: never,
  remove: never,
  reset: never,
  saveRole: never,
  resetRole: never,
  reload: () => undefined,
  select: () => undefined,
};

const dashboard = (over: Partial<Dashboard>): Dashboard => ({
  id: null,
  name: 'Maintenance head',
  owner: 'role',
  ownerRole: 'head',
  ownerName: null,
  items: [...(DEFAULT_DASHBOARDS.head ?? [])],
  omitted: 0,
  isDefault: false,
  sharedWith: [],
  editable: false,
  source: 'code',
  updatedAt: null,
  ...over,
});
const MINE = dashboard({
  id: '10000000-0000-4000-8000-0000000000aa',
  name: 'Cell 7 watch',
  owner: 'me',
  editable: true,
  source: 'saved',
  isDefault: true,
  items: (DEFAULT_DASHBOARDS.head ?? []).slice(0, 2),
});
const replyFor = (over: Partial<DashboardsReply> = {}): DashboardsReply => ({
  role: 'head',
  canSetRoles: false,
  mine: [],
  roleDefault: dashboard({}),
  shared: [],
  ...over,
});

function draw(dashboards: DashboardsReply, asked: string | null = null, figures = true): string {
  const model: DashboardsModel = {
    reply: dashboards,
    figures: figures ? reply : undefined,
    insights: null,
    board: null,
  };
  const client = new QueryClient();
  client.setQueryData(['me'], { user: { role: dashboards.role } });
  return renderToStaticMarkup(
    h(
      QueryClientProvider,
      { client },
      h(
        MemoryRouter,
        null,
        h(DashboardsView, {
          nav: [],
          model,
          shown: dashboardToShow(dashboards, asked),
          figuresFor: () => model.figures,
          actions,
        }),
      ),
    ),
  );
}
const labels = (html: string) =>
  [...html.matchAll(/<section class="v2-card v2-dash-card" aria-label="([^"]+)"/g)].map(
    (m) => m[1],
  );

describe('the dashboard screen (ADR 0120, ADR 0122)', () => {
  it('opens a head on the role’s own cards, each with its number and its door', () => {
    const html = draw(replyFor());
    expect(labels(html)).toHaveLength((DEFAULT_DASHBOARDS.head ?? []).length);
    expect(html).toContain('Fleet availability');
    expect(html).toContain('99.32%');
    // The door is one link with both, in either order (a router link writes its href last).
    expect(html).toMatch(
      /<a(?=[^>]*href="\/analytics\/[^"]+")[^>]*aria-label="Open Fleet availability"/,
    );
    // It is not theirs to change: the one action is a copy.
    expect(html).toContain('Make a copy');
    expect(html).not.toContain('Change cards');
  });

  it('opens on the dashboard the person marked first, and on the one the address names', () => {
    const both = replyFor({ mine: [MINE] });
    expect(labels(draw(both))).toHaveLength(2);
    expect(draw(both)).toContain('Change cards');
    expect(labels(draw(both, 'role'))).toHaveLength((DEFAULT_DASHBOARDS.head ?? []).length);
    expect(keyOf(dashboardToShow(both, 'no-such')!)).toBe(MINE.id);
  });

  it('says how many cards the reader’s role left out of a shared dashboard', () => {
    const withMoney = addCard(DEFAULT_DASHBOARDS.head ?? [], 'figure.money-matters', 'number');
    const cut = visibleItems(withMoney, 'supervisor');
    expect(cut.omitted).toBeGreaterThan(0);
    const shared = dashboard({
      id: '10000000-0000-4000-8000-0000000000bb',
      owner: 'shared',
      ownerName: 'Person 11',
      name: 'Head view',
      items: cut.items,
      omitted: cut.omitted,
    });
    const html = draw(replyFor({ role: 'supervisor', roleDefault: null, shared: [shared] }));
    expect(html).toMatch(/cards? (is|are) left out because your role may not see/);
    expect(html).toContain('Head view, shared by Person 11');
    expect(html).not.toContain('₹');
  });

  it('draws a card that could not be read as one grey line, and the rest of the page with it', () => {
    const html = draw(replyFor(), null, false);
    expect(labels(html)).toHaveLength((DEFAULT_DASHBOARDS.head ?? []).length);
    expect(html).toContain('Could not be read just now.');
  });

  it('tells a login with no dashboard so, and draws no card', () => {
    const html = draw(replyFor({ role: 'operator', roleDefault: null }));
    expect(html).toContain('No dashboard for this login');
    expect(labels(html)).toEqual([]);
  });
});

describe('the catalogue drawer', () => {
  const words = (key: string) => key;
  it('offers a role only the cards it may see', () => {
    const head = catalogueFor('head', '', words).map((each) => each.def.key);
    const supervisor = catalogueFor('supervisor', '', words).map((each) => each.def.key);
    const technician = catalogueFor('technician', '', words).map((each) => each.def.key);
    expect(head).toContain('figure.money-matters');
    expect(supervisor).not.toContain('figure.money-matters');
    expect(technician.length).toBeGreaterThan(0);
    expect(technician.every((key) => key.startsWith('live.'))).toBe(true);
    expect(catalogueFor('operator', '', words)).toEqual([]);
  });

  it('finds a card by a word of its name or its question', () => {
    const t = (key: string) => (key === 'wdg.t.figure.a3-mttr-mtbf' ? 'MTTR and MTBF' : key);
    expect(catalogueFor('head', 'mttr', t).map((each) => each.def.key)).toEqual([
      'figure.a3-mttr-mtbf',
    ]);
  });
});

describe('a card’s settings offer only what the figure holds', () => {
  const t = (key: string) => key;
  const item = (shape: string, scope = {}) => ({
    widget: 'figure.a1-bd-pm',
    shape,
    scope,
    x: 0,
    y: 0,
    w: 6,
    h: 3,
  });
  const of = (shape: string, scope = {}) =>
    Object.fromEntries(
      choicesOf(item(shape, scope), reply, [2025, 2026], t).map((c) => [c.filter, c]),
    );

  it('a number: the years and which of the figure’s numbers', () => {
    const found = of('number', { measure: 5 });
    expect(Object.keys(found)).toEqual(['years', 'measure']);
    expect(found.measure!.options[5]!.label).toBe('Fleet Availability');
    expect(found.years!.options.map((o) => o.key)).toEqual(['all', '2025', '2026']);
  });

  it('a ranked list: which table, which column to rank by, how many rows', () => {
    const found = of('ranked', { table: 0, column: 3, rows: 8 });
    expect(Object.keys(found)).toEqual(['years', 'table', 'column', 'rows']);
    expect(found.column!.options.find((o) => o.key === '3')!.label).toBe('BD Hrs');
  });

  it('a month trend: which row to follow', () => {
    const found = of('trend', { table: 3 });
    expect(Object.keys(found)).toEqual(['years', 'table', 'series']);
    expect(found.series!.options[0]!.label).toBe('Cell 1');
  });
});
