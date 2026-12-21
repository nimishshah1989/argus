import { describe, expect, it } from 'vitest';
import { FIGURES } from '../packages/domain/src/index.js';
import {
  ANALYTICS_ROLES,
  COVERAGE_NOTES,
  DASHBOARD_ROLES,
  DEFAULT_DASHBOARDS,
  GRID_COLUMNS,
  INSIGHT_WIDGETS,
  LIVE_FIELDS,
  MIN_SIZE,
  MONEY_ROLES,
  SOFT_LIMIT,
  WIDGETS,
  WIDGET_KINDS,
  isHome,
  itemProblem,
  mayOpen,
  visibleItems,
  widgetOf,
  type WidgetKind,
} from '../packages/domain/src/widgets/index.js';
import { en, gu } from '../packages/shared/src/i18n/index.js';
import {
  DASHBOARD_MAX_ITEMS,
  LOGIN_ROLES,
  boardTodayReplySchema,
  dashboardItemSchema,
  type DashboardItem,
} from '../packages/shared/src/index.js';

/**
 * The widget catalogue's guards (ADR 0120). A dashboard card is only ever one of these entries, so what holds here
 * holds for every dashboard: each figure and insight is on the shelf once, each card has a door and a list of who may
 * see it, and a card a role may not see never reaches that role.
 */
const words = en as Record<string, string>;

describe('widget catalogue', () => {
  it('registers every figure of the engine exactly once, but the pages behind Today tiles', () => {
    const registered = WIDGETS.flatMap((w) =>
      w.source.type === 'figure' ? [w.source.figure] : [],
    );
    // Bhaven's review row 18: Today's drill-downs are pages behind the tiles, not cards.
    const drills = new Set(['dashboard.drills', 'dashboard.drills-free']);
    const figures = FIGURES.map((f) => f.key).filter((key) => !drills.has(key));
    expect([...registered].sort()).toEqual(figures.sort());
  });

  it('registers every insight exactly once, under the name the reply gives it', () => {
    const insights = WIDGETS.filter((w) => w.source.type === 'insight');
    expect(insights).toHaveLength(13);
    expect(
      insights.map((w) => (w.source.type === 'insight' ? w.source.insight : '')).sort(),
    ).toEqual(Object.keys(INSIGHT_WIDGETS).sort());
    expect(insights.map((w) => w.key).sort()).toEqual(
      Object.values(INSIGHT_WIDGETS)
        .map((each) => `insight.${each.key}`)
        .sort(),
    );
  });

  it('reads each live card from a field the live board sends', () => {
    const sent = Object.keys(boardTodayReplySchema.shape);
    const live = WIDGETS.filter((w) => w.source.type === 'live');
    expect(live).toHaveLength(Object.keys(LIVE_FIELDS).length);
    for (const widget of live)
      expect(sent, widget.key).toContain(widget.source.type === 'live' ? widget.source.field : '');
  });

  it('gives every widget a key a card can store, used once', () => {
    const keys = WIDGETS.map((w) => w.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key, key).toMatch(/^[a-z][a-z0-9._-]{0,59}$/);
  });

  it('gives every widget a drill target that exists', () => {
    for (const widget of WIDGETS) expect(isHome(widget.home), widget.key).toBe(true);
  });

  it('gives every widget a role list, and only real roles', () => {
    for (const widget of WIDGETS) {
      expect(widget.roles.length, widget.key).toBeGreaterThan(0);
      for (const role of widget.roles) expect(LOGIN_ROLES, widget.key).toContain(role);
    }
  });

  it('opens no figure or insight to a role the engine refuses, and no rupees outside heads and admin', () => {
    const money = new Set(FIGURES.filter((f) => f.money).map((f) => f.key));
    for (const widget of WIDGETS) {
      if (widget.source.type === 'live') continue;
      for (const role of widget.roles) expect(ANALYTICS_ROLES, widget.key).toContain(role);
      if (widget.source.type === 'figure' && money.has(widget.source.figure)) {
        expect(widget.money, widget.key).toBe(true);
        expect(widget.roles, widget.key).toEqual(MONEY_ROLES);
      }
    }
    expect(MONEY_ROLES).not.toContain('supervisor');
    expect(ANALYTICS_ROLES).not.toContain('technician');
  });

  it('gives every widget a shape, each of a known kind, with filters it declares', () => {
    for (const widget of WIDGETS) {
      expect(widget.shapes.length, widget.key).toBeGreaterThan(0);
      const kinds = widget.shapes.map((each) => each.kind);
      expect(new Set(kinds).size, widget.key).toBe(kinds.length);
      for (const each of widget.shapes) {
        expect(WIDGET_KINDS, widget.key).toContain(each.kind);
        for (const filter of Object.keys(each.scope))
          expect(widget.filters, `${widget.key} ${each.kind}`).toContain(filter);
      }
      expect(COVERAGE_NOTES, widget.key).toContain(widget.coverage);
    }
  });

  it('has a name and a question for every widget, in both catalogues', () => {
    for (const widget of WIDGETS) {
      for (const key of [`wdg.t.${widget.key}`, `wdg.q.${widget.key}`]) {
        expect(words[key], key).toBeTruthy();
        expect(key in gu, key).toBe(true);
      }
      expect(words[`wdg.q.${widget.key}`], widget.key).toMatch(/\?$/);
    }
    for (const note of COVERAGE_NOTES) expect(words[`wdg.cov.${note}`], note).toBeTruthy();
    const known = new Set([
      ...WIDGETS.flatMap((w) => [`wdg.t.${w.key}`, `wdg.q.${w.key}`]),
      ...COVERAGE_NOTES.map((note) => `wdg.cov.${note}`),
    ]);
    const stray = Object.keys(words).filter(
      (key) => /^wdg\.(t|q|cov)\./.test(key) && !known.has(key),
    );
    expect(stray).toEqual([]);
  });
});

describe('default dashboards', () => {
  it('gives six roles a dashboard, and the operator none', () => {
    expect([...DASHBOARD_ROLES].sort()).toEqual(
      ['admin', 'board', 'head', 'plant_head', 'supervisor', 'technician'].sort(),
    );
  });

  it.each(DASHBOARD_ROLES)('%s: every card is valid, open to the role, and on the grid', (role) => {
    const items = DEFAULT_DASHBOARDS[role] ?? [];
    expect(items.length).toBeGreaterThan(0);
    expect(items.length).toBeLessThanOrEqual(SOFT_LIMIT);
    expect(items.length).toBeLessThanOrEqual(DASHBOARD_MAX_ITEMS);
    for (const item of items) {
      expect(dashboardItemSchema.safeParse(item).success, item.widget).toBe(true);
      expect(itemProblem(item, role), `${item.widget} ${item.shape}`).toBeNull();
    }
    expect(visibleItems(items, role).omitted).toBe(0);
    // No two cards share a cell.
    const taken = new Set<string>();
    for (const item of items)
      for (let x = item.x; x < item.x + item.w; x += 1)
        for (let y = item.y; y < item.y + item.h; y += 1) {
          expect(taken.has(`${x},${y}`), `${item.widget} at ${x},${y}`).toBe(false);
          expect(x).toBeLessThan(GRID_COLUMNS);
          taken.add(`${x},${y}`);
        }
  });
});

describe('card rules', () => {
  const card = (widget: string, shape: WidgetKind, more: Partial<DashboardItem> = {}) => ({
    widget,
    shape,
    scope: {},
    ...MIN_SIZE[shape],
    x: 0,
    y: 0,
    ...more,
  });

  it('refuses what cannot be saved, by its reason', () => {
    expect(itemProblem(card('figure.nope', 'number'), 'admin')).toBe('widget');
    expect(itemProblem(card('figure.dashboard.total-machines', 'table'), 'admin')).toBe('shape');
    expect(itemProblem(card('figure.money-matters', 'number'), 'supervisor')).toBe('forbidden');
    expect(itemProblem(card('figure.dashboard.total-machines', 'number'), 'technician')).toBe(
      'forbidden',
    );
    expect(itemProblem(card('figure.registers', 'table', { w: 2 }), 'head')).toBe('size');
    expect(itemProblem(card('figure.registers', 'number', { x: 10 }), 'head')).toBe('grid');
    for (const bad of [{ x: -1 }, { y: 0.5 }, { w: 3.5 }, { h: Number.NaN }])
      expect(itemProblem(card('figure.registers', 'number', bad), 'head')).toBe('grid');
    expect(
      itemProblem(card('live.tickets', 'number', { scope: { years: '2026' } }), 'technician'),
    ).toBe('filter');
    expect(
      itemProblem(
        card('figure.dashboard.total-breakdowns', 'number', { scope: { years: 'last' } }),
        'head',
      ),
    ).toBe('filter');
    expect(
      itemProblem(
        card('figure.dashboard.total-breakdowns', 'number', { scope: { years: '2024-2026' } }),
        'head',
      ),
    ).toBeNull();
  });

  it('leaves a forbidden card out for a lower role and says how many', () => {
    const shared = [
      card('figure.money-matters', 'number'),
      card('figure.dashboard.fleet-availability', 'number', { x: 3 }),
      card('live.still-open', 'number', { x: 6 }),
      card('figure.gone-from-the-catalogue', 'number', { x: 9 }),
    ];
    expect(visibleItems(shared, 'plant_head')).toMatchObject({ omitted: 0 });
    expect(visibleItems(shared, 'plant_head').items).toHaveLength(3);
    const supervisor = visibleItems(shared, 'supervisor');
    expect(supervisor.items.map((item) => item.widget)).toEqual([
      'figure.dashboard.fleet-availability',
      'live.still-open',
    ]);
    expect(supervisor.omitted).toBe(1);
    const technician = visibleItems(shared, 'technician');
    expect(technician.items.map((item) => item.widget)).toEqual(['live.still-open']);
    expect(technician.omitted).toBe(2);
    expect(visibleItems(shared, 'operator')).toEqual({ items: [], omitted: 3 });
  });

  it('opens every widget to at least one role that has a dashboard', () => {
    for (const widget of WIDGETS)
      expect(
        DASHBOARD_ROLES.some((role) => mayOpen(widget, role)),
        widget.key,
      ).toBe(true);
    expect(widgetOf('live.tickets')?.roles).not.toContain('operator');
  });
});
