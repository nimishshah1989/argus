// @vitest-environment node
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import '../../i18n/index.js';
import { ACTION_CENTER_PATH } from '../analytics/groups.js';
import { place, sectionsFor } from '../analytics/shell/shell-data.js';
import { LIVE_ENTRIES } from './live.js';
import { routeOf, type LiveEntry } from './live-frame.js';
import { QuestionTabs } from './section-tabs.js';

/**
 * ADR 0078 decision 1: every page shows one tab row, made only of its own question's tabs, with its own tab pressed.
 * The row is drawn for real (the role in the query cache, the router around it) and read back as the reader sees it.
 */
const row = (pathname: string, search = '', role = 'head') => {
  const client = new QueryClient();
  client.setQueryData(['me'], { user: { role } });
  const markup = renderToStaticMarkup(
    h(
      QueryClientProvider,
      { client },
      h(MemoryRouter, null, h(QuestionTabs, { pathname, search })),
    ),
  );
  const label = /role="group" aria-label="([^"]*)"/.exec(markup)?.[1] ?? null;
  const tabs = [...markup.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>([^<]*)</g)].map(
    ([, pressed, text]) => (pressed === 'true' ? `[${text}]` : text),
  );
  return { label, tabs };
};

const entry = (group: LiveEntry['group'], screen: string) => {
  const route = routeOf({ group, section: 'today', screen });
  return row(route.pathname, route.search);
};

describe('the one tab row of a question page', () => {
  it('marks the Breakdown explorer on each of its routes, in Why machines stop’s row (the log first)', () => {
    const main = ['Breakdown log', '[Breakdown explorer]', 'Problems', 'Why-Why', 'Compare'];
    // The explorer's second row (Bhaven's review row 59): the old tool's nine pages, then Shift KPIs (ADR 0320), the
    // page's own pressed.
    const nine = (pressed: string) =>
      [
        'BD % and PM split',
        'Category analysis',
        'Cell analysis',
        'MTTR and MTBF',
        'Age analysis',
        'Bottleneck analysis',
        'Forecast Lab',
        'Money Matters',
        'OEM analytics',
        'Shift KPIs',
      ].map((name) => (name === pressed ? `[${name}]` : name));
    for (const [screen, pressed] of [
      ['a3-mttr-mtbf', 'MTTR and MTBF'],
      ['a1-bd-pm', 'BD % and PM split'],
      ['a2-category-cell', 'Category analysis'],
    ] as const)
      expect(entry('breakdowns', screen), screen).toEqual({
        label: 'Screens in Why machines stop',
        tabs: [...main, ...nine(pressed)],
      });
    expect(row('/analytics/breakdowns', 'screen=a2-category-cell&part=cell').tabs).toEqual([
      ...main,
      ...nine('Cell analysis'),
    ]);
    expect(entry('forecast-scorecard', 'a9-bottleneck-forecast').tabs).toEqual([
      ...main,
      ...nine('Bottleneck analysis'),
    ]);
    expect(entry('machines', 'oem-analytics').tabs).toEqual([...main, ...nine('OEM analytics')]);
    // Shift KPIs is the row's last item since Park for later left the menu (ADR 0320).
    expect(entry('breakdowns', 'shift-kpis').tabs).toEqual([...main, ...nine('Shift KPIs')]);
  });

  it('gives Manpower the team’s tabs and the PM calendar no row (ADR 0086, ADR 0100)', () => {
    expect(entry('breakdowns', 'a4-manpower')).toEqual({
      label: 'Screens in Is the team coping',
      tabs: ['[Manpower]', 'Manpower planner', 'Work flow', 'Floor phones'],
    });
    // PM dates (ADR 0095 on screen) joins the PM calendar, so the PM entry gets its row.
    expect(entry('pm', 'pm-calendar')).toEqual({
      label: 'Screens in Is planned work on time',
      // ADR 0315: PM analytics is the third (Bhaven's review row PM20).
      tabs: ['PM dates', '[Planned work]', 'PM analytics'],
    });
  });

  it('draws no tab row on Today, the Action Center or Team Focus: they open from Today’s cards (Bhaven’s review row 3)', () => {
    for (const r of [
      row(ACTION_CENTER_PATH),
      entry('today', 'team-focus'),
      entry('today', 'dashboard'),
    ]) {
      expect(r.label).toBeNull();
      expect(r.tabs).toEqual([]);
    }
  });

  it('draws no row on My dashboard, which opens from the profile menu since Park for later left the menu (ADR 0320)', () => {
    const r = row('/analytics/today/dashboards');
    expect(r.label).toBeNull();
    expect(r.tabs).toEqual([]);
  });

  it('puts Money Matters in the Breakdown explorer for a money role, and draws no row for a login it is withheld from', () => {
    expect(entry('cost', 'money-matters').tabs).toContain('[Money Matters]');
    expect(entry('cost', 'money-matters').tabs).toContain('[Breakdown explorer]');
    expect(row('/analytics/cost', '', 'supervisor').label).toBeNull();
    expect(row('/analytics/breakdowns', 'screen=a1-bd-pm', 'supervisor').tabs).not.toContain(
      'Money Matters',
    );
  });

  it('marks the register on one machine’s page, and draws no row on the Guide (one tab)', () => {
    expect(row('/analytics/machines/abc').tabs[0]).toBe('[Machines]');
    expect(row('/analytics/guide').label).toBeNull();
  });
});

describe('the rail and the tab row agree', () => {
  it('marks on the rail the question whose tabs each live screen shows', () => {
    for (const live of LIVE_ENTRIES) {
      const { pathname, search } = routeOf(live);
      expect(place(sectionsFor('head'), pathname, search).section.id, live.screen).toBe(
        live.section,
      );
    }
  });
});
