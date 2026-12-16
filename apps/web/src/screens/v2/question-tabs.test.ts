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
  it('marks the Breakdown explorer on each of its four routes, in Why machines stop’s row (the log first)', () => {
    for (const screen of ['a3-mttr-mtbf', 'a1-bd-pm', 'a2-category-cell', 'shift-kpis'])
      expect(entry('breakdowns', screen), screen).toEqual({
        label: 'Screens in Why machines stop',
        tabs: ['Breakdown log', '[Breakdown explorer]', 'Problems', 'Why-Why', 'Fix Finder'],
      });
  });

  it('gives Manpower the team’s tabs and the PM calendar no row (ADR 0086, ADR 0100)', () => {
    expect(entry('breakdowns', 'a4-manpower')).toEqual({
      label: 'Screens in Is the team coping',
      tabs: ['[Manpower]', 'Manpower planner', 'Work flow'],
    });
    // PM dates (ADR 0095 on screen) joins the PM calendar, so the PM entry gets its row.
    expect(entry('pm', 'pm-calendar')).toEqual({
      label: 'Screens in Is planned work on time',
      tabs: ['PM dates', '[Planned work]'],
    });
  });

  it('gives Bottleneck the machines’ tabs, with Risk next pressed', () => {
    expect(entry('forecast-scorecard', 'a9-bottleneck-forecast')).toEqual({
      label: 'Screens in Which machines hurt',
      tabs: [
        'Machines',
        'Age',
        'OEM',
        '[Risk next]',
        'Compare',
        'Footprint',
        'Energy',
        'Cell moves',
      ],
    });
  });

  it('gives the Action Center, Team Focus and the inbox What needs me now’s row', () => {
    expect(row(ACTION_CENTER_PATH).tabs).toEqual([
      'Inbox',
      '[Nudges]',
      'Owners',
      'My dashboard',
      'Emergencies',
    ]);
    expect(entry('today', 'team-focus').tabs).toEqual([
      'Inbox',
      'Nudges',
      '[Owners]',
      'My dashboard',
      'Emergencies',
    ]);
    expect(entry('today', 'dashboard').tabs).toEqual([
      '[Inbox]',
      'Nudges',
      'Owners',
      'My dashboard',
      'Emergencies',
    ]);
    expect(row('/analytics/today/dashboards').tabs).toEqual([
      'Inbox',
      'Nudges',
      'Owners',
      '[My dashboard]',
      'Emergencies',
    ]);
  });

  it('puts Money Matters under the month for a money role, and draws no row for a login it is withheld from', () => {
    expect(entry('cost', 'money-matters').tabs).toEqual([
      'Monthly',
      'Annual',
      '[Money]',
      'Forecast',
    ]);
    expect(row('/analytics/cost', '', 'supervisor').label).toBeNull();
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
