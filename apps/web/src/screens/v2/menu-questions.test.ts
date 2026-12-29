// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { en, gu } from '@uptimo/shared/i18n';
import '../../i18n/index.js';
import { Shell } from '../../ui/v2/shell.js';
import { filterEntries } from '../../ui/v2/palette-match.js';
import { CHECKLIST_PATH } from '../analytics/groups.js';
import {
  SECTIONS,
  locate,
  place,
  searchEntries,
  sectionsFor,
} from '../analytics/shell/shell-data.js';
import { headerLinks, navItems, paletteEntries, recordsToFix } from './nav.js';
import type { FiguresPart } from './printed-page/printed.js';

/**
 * The menu of seven floor words (ADR 0086, which replaces the five-question rail of ADR 0072 decision 5 and ADR 0078):
 * the rail names Today, Machines, Breakdowns, PM, Spares, Team and Reports, each entry keeps its question as the line
 * above its pages, its tabs are the pages ADR 0078 lists (the PM calendar now under PM, the log first under
 * Breakdowns), the Guide and the Data checklist sit in the header, and the explorer's four routes share one tab but
 * stay reachable. Spares opens its own page, /spares (S72).
 */
const catalogue = en as Record<string, string>;
const english = (key: string, values?: Record<string, string | number>) => {
  const plural =
    values?.count !== undefined ? `${key}_${values.count === 1 ? 'one' : 'other'}` : key;
  return (catalogue[plural] ?? catalogue[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    String(values?.[name] ?? ''),
  );
};
/** The Breakdown explorer's second row (Bhaven's review row 59), by its English words. */
const NINE = [
  'BD % and PM split',
  'Category analysis',
  'Cell analysis',
  'MTTR and MTBF',
  'Age analysis',
  'Bottleneck analysis',
  'Forecast Lab',
  'Money Matters',
  'OEM analytics',
  // Shift KPIs joined the row when Park for later left the menu (ADR 0320).
  'Shift KPIs',
];

const rail = (role: string | undefined) => navItems('today', role, (key) => english(key));
const tabs = (role: string, id: string) =>
  sectionsFor(role)
    .find((section) => section.id === id)
    ?.tabs.map((tab) => [english(tab.label), tab.to]);

describe('the rail names seven entries in the floor’s words', () => {
  it('names them in the ADR’s words, in the top menu’s order (ADR 0230), then Chat and the desk', () => {
    expect(rail('head').map((item) => item.label)).toEqual([
      'Today',
      'Breakdowns',
      'Machines',
      'Spares',
      'PM',
      'Team',
      'Reports',
      // Park for later is off the menu for every role (Nimish, 23 Dec 2026; ADR 0320).
      'Chat',
      'Desk',
    ]);
    for (const role of ['admin', 'head', 'supervisor', 'plant_head', undefined])
      expect(
        rail(role).map((item) => item.id),
        String(role),
      ).not.toContain('park');
    expect(
      SECTIONS.filter((section) => !section.header).map((section) => english(section.label)),
    ).toEqual([
      'Today',
      'Machines',
      'Breakdowns',
      'PM',
      'Spares',
      'Team',
      'Reports',
      'Park for later',
    ]);
  });

  it('keeps each entry’s question, as the line above its pages', () => {
    expect(
      SECTIONS.filter((section) => !section.header).map((section) =>
        english(section.question ?? section.label),
      ),
    ).toEqual([
      'What needs me now',
      // Machines has no question line any more: it spoke of breakdowns (Bhaven’s review row 37).
      'Machines',
      'Why machines stop',
      'Is planned work on time',
      'Do we have the parts',
      'Is the team coping',
      'How the month and the year went',
      'What was taken off the main screens, kept as it was',
    ]);
  });

  it('keeps the Guide off the rail for every login', () => {
    for (const role of ['head', 'supervisor', 'operator', 'board', undefined])
      expect(
        rail(role).map((item) => item.id),
        String(role),
      ).not.toContain('guide');
  });

  it('gives each question both an English and a Gujarati label', () => {
    for (const section of SECTIONS)
      for (const key of [
        section.label,
        ...(section.question ? [section.question] : []),
        ...section.tabs.map((tab) => tab.label),
      ]) {
        expect(en[key], key).toBeTruthy();
        expect(gu[key], key).toBeTruthy();
      }
  });
});

describe('each question holds the pages ADR 0078 lists, in its order and with its tab names', () => {
  it('What needs me now: the inbox, with the nudges (Action Center) and the owners (Team Focus) as pages that draw no tab (Bhaven’s review row 3)', () => {
    expect(tabs('head', 'today')).toEqual([
      ['Inbox', '/analytics/today'],
      ['Nudges', '/analytics/today/action-center'],
      ['Owners', '/analytics/today?screen=team-focus'],
      // What Park for later held, now drawn under Today with no tab (ADR 0320).
      ['My dashboard', '/analytics/today/dashboards'],
      ['Emergencies', '/analytics/emergencies'],
      ['Data checklist', CHECKLIST_PATH],
    ]);
    const today = sectionsFor('head').find((section) => section.id === 'today');
    expect(today?.tabs.filter((tab) => !tab.hidden).map((tab) => tab.to)).toEqual([
      '/analytics/today',
    ]);
  });

  it('Park for later: its list alone, by its address only; its pages found new homes (ADR 0320)', () => {
    expect(tabs('head', 'park')).toEqual([['Park for later', '/analytics/park']]);
    expect(SECTIONS.find((section) => section.id === 'park')?.offMenu).toBe(true);
    const found = searchEntries(sectionsFor('head')).map((entry) => entry.to);
    expect(found).not.toContain('/analytics/park');
    expect(found).toContain('/analytics/today/dashboards');
    expect(found).toContain('/analytics/emergencies');
    expect(found).toContain('/analytics/breakdowns?screen=shift-kpis');
  });

  it('Breakdowns: the log first, then the explorer, Problems, Why-Why and Compare (row 50); Fix Finder moved into the Desk (row 86)', () => {
    // The explorer's ten items follow it (each draws in its second row, not this one: next test).
    expect(tabs('head', 'problems')?.filter(([label]) => !NINE.includes(label ?? ''))).toEqual([
      ['Breakdown log', '/analytics/breakdowns'],
      ['Breakdown explorer', '/analytics/breakdowns?screen=a3-mttr-mtbf'],
      ['Problems', '/analytics/breakdowns?screen=a10-problems'],
      [en['analytics.screen.a6-why-why'], '/analytics/breakdowns?screen=a6-why-why'],
      ['Compare', '/analytics/machines?screen=compare'],
    ]);
  });

  it("Breakdown explorer: the old tool's nine pages in Bhaven's order, then Shift KPIs, in a second row (rows 59–65, 87; ADR 0320)", () => {
    const problems = sectionsFor('head').find((section) => section.id === 'problems');
    const row = problems?.tabs
      .filter((tab) => tab.under === '/analytics/breakdowns?screen=a3-mttr-mtbf')
      .map((tab) => [english(tab.label), tab.to]);
    expect(row).toEqual([
      ['BD % and PM split', '/analytics/breakdowns?screen=a1-bd-pm'],
      ['Category analysis', '/analytics/breakdowns?screen=a2-category-cell'],
      ['Cell analysis', '/analytics/breakdowns?screen=a2-category-cell&part=cell'],
      ['MTTR and MTBF', '/analytics/breakdowns?screen=a3-mttr-mtbf'],
      ['Age analysis', '/analytics/machines?screen=a8-age'],
      ['Bottleneck analysis', '/analytics/forecast-scorecard'],
      ['Forecast Lab', '/analytics/forecast-scorecard?screen=forecast-lab'],
      ['Money Matters', '/analytics/cost'],
      ['OEM analytics', '/analytics/machines?screen=oem-analytics'],
      ['Shift KPIs', '/analytics/breakdowns?screen=shift-kpis'],
    ]);
    const supervisor = sectionsFor('supervisor').find((section) => section.id === 'problems');
    expect(supervisor?.tabs.map((tab) => tab.to)).not.toContain('/analytics/cost');
  });

  it('Machines: the register, Footprint, Energy, Cell moves and the Factory map (row 38); Age, OEM and Risk next moved to the Breakdown explorer (rows 63–65)', () => {
    expect(tabs('head', 'machines')).toEqual([
      ['Machines', '/analytics/machines'],
      // ADR 0280: what size of part each machine can take.
      ['Capacity by size', '/analytics/capacity'],
      ['Footprint', '/analytics/machines?screen=a7-footprint'],
      ['Energy', '/analytics/machines?screen=a5-energy'],
      ['Cell moves', '/analytics/machines?screen=cell-change-log'],
      ['Factory map', '/analytics/machines?show=map'],
    ]);
    const machines = sectionsFor('head').find((section) => section.id === 'machines');
    expect(machines?.tabs.filter((tab) => tab.hidden)).toEqual([]);
  });

  it('Team holds Manpower and PM holds Planned work (the PM calendar), with no tab pointing into Today', () => {
    expect(tabs('head', 'people')).toEqual([
      [en['analytics.screen.a4-manpower'], '/analytics/breakdowns?screen=a4-manpower'],
      // ADR 0100: the manpower planner sits with the team.
      ['Manpower planner', '/analytics/planner'],
      // ADR 0110: the Work flow page and its day view sit with the team.
      ['Work flow', '/analytics/work-flow'],
      // ADR 0340: workers' floor phones, problems first.
      ['Floor phones', '/analytics/floor-phones'],
    ]);
    expect(tabs('head', 'pm')).toEqual([
      // PM opens on the loaded PM dates; the calendar is the second tab (Nimish, 15 Dec 2026).
      ['PM dates', '/analytics/pm-dates'],
      ['Planned work', '/analytics/pm'],
      // ADR 0315: points ticked and time taken (Bhaven's review row PM20).
      ['PM analytics', '/analytics/pm-analytics'],
    ]);
    expect(tabs('head', 'people')?.map(([, to]) => to)).not.toContain('/analytics/today');
  });

  it('opens each entry on its first page: Breakdowns opens the log, Team opens Manpower', () => {
    expect(rail('head').map((item) => item.href)).toEqual([
      '/analytics/today',
      '/analytics/breakdowns',
      '/analytics/machines',
      '/spares',
      '/analytics/pm-dates',
      '/analytics/breakdowns?screen=a4-manpower',
      '/analytics/reports',
      '/chat',
      '/desk/mine',
    ]);
  });

  it('How the month went: Monthly and Annual; Money and the Forecast Lab moved to the Breakdown explorer (row 65)', () => {
    expect(tabs('head', 'reports')).toEqual([
      ['Monthly', '/analytics/reports'],
      ['Annual', '/analytics/reports?screen=annual-report'],
    ]);
  });

  it('points every entry at a route the app serves, and marks a tab on its own page', () => {
    for (const section of SECTIONS)
      for (const tab of section.tabs) {
        const [path = '', query = ''] = tab.to.split('?');
        expect(locate(path, query)?.tab.to, tab.to).toBe(tab.to);
      }
    expect(locate('/analytics/breakdowns', 'screen=a4-manpower')?.section.id).toBe('people');
    expect(locate('/analytics/forecast-scorecard', '')?.section.id).toBe('problems');
    expect(locate('/analytics/pm', '')?.section.id).toBe('pm');
    expect(locate('/analytics/cost', '')?.section.id).toBe('problems');
  });
});

describe('the explorer is one tab for its four routes, and each stays reachable', () => {
  const folded = [
    '/analytics/breakdowns?screen=a1-bd-pm',
    '/analytics/breakdowns?screen=a2-category-cell',
    '/analytics/breakdowns?screen=shift-kpis',
  ];

  it('marks the explorer tab from each of them; the shift page is the last item of its row (ADR 0320)', () => {
    const all = SECTIONS.flatMap((section) => section.tabs.map((tab) => tab.to));
    expect(all).toContain('/analytics/breakdowns?screen=shift-kpis');
    for (const to of [...folded, '/analytics/breakdowns?screen=a2-category-cell&part=cell']) {
      const [path = '', query = ''] = to.split('?');
      expect(place(sectionsFor('head'), path, query).tab?.to, to).toBe(
        '/analytics/breakdowns?screen=a3-mttr-mtbf',
      );
    }
  });

  it('is still found by the search, under the entry it sits in', () => {
    const pages = paletteEntries(searchEntries(sectionsFor('head')), english);
    const find = (query: string) => filterEntries(pages, query).map((row) => row.to);
    expect(find('pm')).toContain('/analytics/breakdowns?screen=a1-bd-pm');
    expect(find('category')).toContain('/analytics/breakdowns?screen=a2-category-cell');
    expect(find('shift')).toContain('/analytics/breakdowns?screen=shift-kpis');
    expect(pages.find((p) => p.to.endsWith('a1-bd-pm'))?.hint).toBe('Screen in Breakdowns');
  });

  it('keeps every page findable by its own old name, hinted with its menu entry', () => {
    const pages = paletteEntries(searchEntries(sectionsFor('head')), english);
    const hint = (text: string) => pages.find((p) => p.text === text)?.hint;
    expect(hint('Action Center')).toBe('Screen in Today');
    expect(hint('Team Focus')).toBe('Screen in Today');
    expect(hint('Bottleneck and forecast')).toBe('Screen in Breakdowns');
    expect(hint('PM calendar')).toBe('Screen in PM');
    expect(hint('Money Matters')).toBe('Screen in Breakdowns');
    expect(hint('Forecast Lab')).toBe('Screen in Breakdowns');
    expect(hint('Monthly report')).toBe('Screen in Reports');
    expect(hint('Annual report')).toBe('Screen in Reports');
  });

  it('lists a page once even when it is both a tab and a screen of a group', () => {
    const manpower = searchEntries(sectionsFor('head')).filter(
      (entry) => entry.to === '/analytics/breakdowns?screen=a4-manpower' && entry.section !== null,
    );
    expect(manpower).toEqual([
      {
        to: '/analytics/breakdowns?screen=a4-manpower',
        name: 'analytics.screen.a4-manpower',
        section: 'ashell.section.team',
      },
    ]);
  });
});

describe('the Guide and the Data checklist live in the header', () => {
  it('gives a login that reads the figures the records to fix, then the Guide', () => {
    const links = headerLinks(null, 'head', 7, english);
    expect(links.map((link) => [link.label, link.href])).toEqual([
      ['7 records to fix', CHECKLIST_PATH],
      ['Guide', '/analytics/guide'],
    ]);
    expect(links[0]).toMatchObject({ tone: 'risk' });
    expect(links[0]).toMatchObject({ kind: 'pill' });
    expect(links[1]).toMatchObject({ kind: 'help' });
    expect(headerLinks(null, 'head', 1, english)[0]?.label).toBe('1 record to fix');
  });

  it('names the checklist plainly when nothing waits, or the engine has not counted', () => {
    for (const count of [0, null]) {
      const [checklist] = headerLinks(null, 'supervisor', count, english);
      expect(checklist).toMatchObject({ label: 'Data checklist', tone: 'neutral' });
    }
  });

  it('gives a login the engine refuses the Guide alone, marked on the Guide', () => {
    for (const role of ['operator', 'board'])
      expect(headerLinks('guide', role, 3, english)).toEqual([
        expect.objectContaining({ id: 'guide', current: true }),
      ]);
  });

  it('counts the records from the engine’s data-checklist figure, null when not computed', () => {
    const reply = (status: string, value: unknown) =>
      ({
        asOf: '2026-12-13',
        figures: [{ key: 'data-checklist', status, value }],
      }) as unknown as FiguresPart;
    const items = [
      { group: 'bd_mach', key: 'a', plain: 'x' },
      { group: 'mc_age', key: 'b', plain: 'y' },
    ];
    expect(recordsToFix(reply('ready', { items }))).toBe(2);
    expect(recordsToFix(reply('not_computed', null))).toBeNull();
    expect(recordsToFix(undefined)).toBeNull();
  });

  it('lets the search open the checklist for the admin and the head (who had Park for later), not for a login refused the figures', () => {
    expect(searchEntries(sectionsFor('head')).map((e) => e.to)).toContain(CHECKLIST_PATH);
    expect(searchEntries(sectionsFor('plant_head')).map((e) => e.to)).not.toContain(CHECKLIST_PATH);
    expect(searchEntries(sectionsFor('operator')).map((e) => e.to)).toEqual(['/analytics/guide']);
  });

  it('draws the links in the header, after the title, and the profile last; no bell when nothing opens from it', () => {
    const markup = renderToStaticMarkup(
      createElement(Shell, {
        nav: rail('head'),
        title: 'Today',
        links: headerLinks(null, 'head', 7, english),
        account: createElement('span', { className: 'me' }, 'Me'),
        children: null,
      }),
    );
    const header = markup.slice(markup.indexOf('<header'), markup.indexOf('</header>'));
    const at = (needle: string) => header.indexOf(needle);
    expect(at('7 records to fix')).toBeGreaterThan(at('Today'));
    expect(at('href="/analytics/guide"')).toBeGreaterThan(at('7 records to fix'));
    expect(at('aria-label="Guide"')).toBeGreaterThan(0);
    expect(at('class="me"')).toBeGreaterThan(at('href="/analytics/guide"'));
    expect(at('v2-alerts')).toBe(-1);
    expect(markup.slice(markup.indexOf('<nav'), markup.indexOf('</nav>'))).not.toContain(
      'href="/analytics/guide"',
    );
  });
});
