import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import type { DashboardItem } from '@uptimo/shared';
import { DEFAULT_DASHBOARDS, START_SIZE, WIDGETS, type WidgetDef } from '@uptimo/domain/widgets';
import { fill } from '../../../i18n/fill.js';
import { groupOfScreen } from '../../analytics/groups.js';
import { realReply } from '../figures/real-reply.js';
import type { Translate } from '../figures/read.js';
import { PAGE_INSIGHTS, blocksFor, type InsightPage } from '../insights/blocks.js';
import { fixtureCodeOf, insightsFixture } from '../insights/reply-fixture.js';
import { cardOf, homeHref, type CardBody, type Sources } from './card.js';

const t: Translate = (key, values) =>
  fill(
    ((en as Record<string, string>)[key] ?? key).replaceAll('{{', '{').replaceAll('}}', '}'),
    values ?? {},
  );

const reply = realReply();
const blocks = Object.fromEntries(
  (Object.keys(PAGE_INSIGHTS) as InsightPage[])
    .flatMap((page) => blocksFor(page, insightsFixture, fixtureCodeOf, t))
    .map((block) => [block.key, block]),
);
const sources: Sources = {
  figures: () => reply,
  insights: blocks,
  board: {
    now: '2026-11-11T06:00:00.000Z',
    from: '2026-11-10T18:30:00.000Z',
    to: '2026-11-11T18:30:00.000Z',
    tickets: 7,
    notStarted: 1,
    stillOpen: 3,
    responseMin: 12,
    repairMin: 95,
    waitingMin: 30,
    responseCount: 6,
    responseClosed: 5,
    repairCount: 4,
    repairClosed: 4,
  },
};

const cardFor = (widget: WidgetDef, at: number): DashboardItem => {
  const shape = widget.shapes[at]!;
  return {
    widget: widget.key,
    shape: shape.kind,
    scope: { ...shape.scope },
    x: 0,
    y: 0,
    ...START_SIZE[shape.kind],
  };
};
const every = WIDGETS.flatMap((widget) => widget.shapes.map((_, at) => [widget, at] as const));

/** Figures the frozen plant has nothing for: no cost on its reports, no open backlog, no PM planned, no pair compared. */
const HOLDS_NOTHING = new Set([
  'figure.compare.spares-cost',
  'figure.team-focus.cost',
  'figure.action-center.spares-spend',
  'figure.shift-kpis.backlog',
]);

function assertDrawn(body: CardBody, label: string) {
  if (body.kind === 'number') expect(body.value, label).not.toBe('');
  if (body.kind === 'ranked') {
    expect(body.rows.length, label).toBeGreaterThan(0);
    for (const row of body.rows) expect(Number.isFinite(row.value), label).toBe(true);
  }
  if (body.kind === 'table') {
    expect(body.table.rows.length, label).toBeGreaterThan(0);
    for (const row of body.table.rows) expect(row.length, label).toBe(body.table.header.length);
  }
  if (body.kind === 'trend' || body.kind === 'chart') {
    const spec = body.spec;
    if (spec.kind === 'scatter') expect(spec.points.length, label).toBeGreaterThan(0);
    else if ('series' in spec) {
      expect(spec.series.length, label).toBeGreaterThan(0);
      for (const series of spec.series) {
        expect(series.values.length, label).toBe(spec.categories.length);
        expect(
          series.values.some((value) => typeof value === 'number'),
          label,
        ).toBe(true);
      }
    }
  }
  if (body.kind === 'finding') expect(body.sentence, label).not.toBe('');
}

describe('every card of the catalogue draws from what the engine really answers (ADR 0120)', () => {
  it.each(every)('%o shape %i', (widget, at) => {
    const item = cardFor(widget, at);
    const label = `${widget.key} as ${item.shape}`;
    const card = cardOf(item, sources, t);
    expect(card, label).not.toBeNull();
    if (HOLDS_NOTHING.has(widget.key)) {
      expect(card!.body.kind, label).toBe('none');
      return;
    }
    // The shape asked for is the shape drawn, or an insight's own quiet line; never "nothing here" on a real plant.
    expect([item.shape, 'quiet'], label).toContain(card!.body.kind);
    assertDrawn(card!.body, label);
  });

  it('names every card and its question in words, not keys', () => {
    for (const widget of WIDGETS) {
      const card = cardOf(cardFor(widget, 0), sources, t)!;
      expect(card.title, widget.key).not.toMatch(/^wdg\./);
      expect(card.question, widget.key).not.toMatch(/^wdg\./);
      expect(card.coverage, widget.key).not.toMatch(/^wdg\./);
    }
  });

  it('opens every card on a page that exists', () => {
    for (const widget of WIDGETS) {
      const href = homeHref(widget.home);
      if ('path' in widget.home) expect(href, widget.key).toBe('/desk/board');
      else if (widget.home.screen !== 'dashboard' && widget.home.screen !== 'action-center') {
        expect(groupOfScreen(widget.home.screen), widget.key).not.toBeNull();
        expect(href, widget.key).toContain(`screen=${widget.home.screen}`);
      } else expect(href, widget.key).toMatch(/^\/analytics\/today/);
    }
  });

  it('draws every card of the six standard dashboards', () => {
    for (const [role, items] of Object.entries(DEFAULT_DASHBOARDS))
      for (const item of items ?? []) {
        const card = cardOf(item, sources, t);
        expect(card, `${role} ${item.widget}`).not.toBeNull();
        if (!HOLDS_NOTHING.has(item.widget))
          expect(card!.body.kind, `${role} ${item.widget} as ${item.shape}`).not.toBe('none');
      }
  });

  it('says why when there is nothing to draw, and never invents a number', () => {
    const none: Sources = { figures: () => undefined, insights: null, board: null };
    for (const widget of WIDGETS)
      expect(cardOf(cardFor(widget, 0), none, t)!.body, widget.key).toEqual({
        kind: 'none',
        why: 'unread',
      });
    const noMoney: Sources = {
      ...sources,
      figures: () => ({
        ...reply,
        figures: reply.figures.filter((f) => f.key !== 'money-matters'),
      }),
    };
    const money = WIDGETS.find((widget) => widget.key === 'figure.money-matters')!;
    expect(cardOf(cardFor(money, 0), noMoney, t)!.body).toEqual({ kind: 'none', why: 'withheld' });
  });

  it('skips a card whose widget the catalogue no longer has', () => {
    expect(cardOf({ ...cardFor(WIDGETS[0]!, 0), widget: 'figure.gone' }, sources, t)).toBeNull();
  });
});
