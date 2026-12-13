// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { en, gu } from '@uptimo/shared/i18n';
import '../../i18n/index.js';
import { Shell } from '../../ui/v2/shell.js';
import { filterEntries } from '../../ui/v2/palette-match.js';
import { CHECKLIST_PATH } from '../analytics/groups.js';
import { SECTIONS, locate, searchEntries, sectionsFor } from '../analytics/shell/shell-data.js';
import { headerLinks, navItems, paletteEntries, recordsToFix } from './nav.js';
import type { FiguresPart } from './printed-page/printed.js';

/**
 * The menu of five questions (ADR 0071 decision 5, UX-RULES 8a/8b, wireframe S01): the rail names five questions, each
 * section's tabs are the pages the ADR lists for it, the Guide and the Data checklist sit in the header, and a page the
 * ADR folds into another has no entry of its own but stays reachable.
 */
const catalogue = en as Record<string, string>;
const english = (key: string, values?: Record<string, string | number>) => {
  const plural =
    values?.count !== undefined ? `${key}_${values.count === 1 ? 'one' : 'other'}` : key;
  return (catalogue[plural] ?? catalogue[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    String(values?.[name] ?? ''),
  );
};
const rail = (role: string | undefined) => navItems('today', role, (key) => english(key));
const tabs = (role: string, id: string) =>
  sectionsFor(role)
    .find((section) => section.id === id)
    ?.tabs.map((tab) => [english(tab.label), tab.to]);

describe('the rail asks five questions', () => {
  it('names them in the ADR’s words and order, then the desk', () => {
    expect(rail('head').map((item) => item.label)).toEqual([
      'What needs me now',
      'Why machines stop',
      'Which machines hurt',
      'Is the team coping',
      'How the month went',
      'Desk',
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
      for (const key of [section.label, ...section.tabs.map((tab) => tab.label)]) {
        expect(en[key], key).toBeTruthy();
        expect(gu[key], key).toBeTruthy();
      }
  });
});

describe('each question holds the pages the ADR lists', () => {
  it('What needs me now is Today alone (Action Center and Team Focus fold into it)', () => {
    expect(tabs('head', 'today')).toEqual([['Today', '/analytics/today']]);
  });

  it('Why machines stop: the explorer, the log, Problem Analysis, Why-Why and Fix Finder', () => {
    expect(tabs('head', 'problems')).toEqual([
      ['Breakdown explorer', '/analytics/breakdowns?screen=a3-mttr-mtbf'],
      ['Breakdown log', '/analytics/breakdowns'],
      ['Problem analysis', '/analytics/breakdowns?screen=a10-problems'],
      [en['analytics.screen.a6-why-why'], '/analytics/breakdowns?screen=a6-why-why'],
      [en['analytics.screen.fix-finder'], '/analytics/breakdowns?screen=fix-finder'],
    ]);
  });

  it('Which machines hurt: the register, the four lenses, Compare and the cell log', () => {
    expect(tabs('head', 'machines')?.map(([, to]) => to)).toEqual([
      '/analytics/machines',
      '/analytics/machines?screen=a8-age',
      '/analytics/machines?screen=a7-footprint',
      '/analytics/machines?screen=oem-analytics',
      '/analytics/machines?screen=a5-energy',
      '/analytics/machines?screen=compare',
      '/analytics/machines?screen=cell-change-log',
    ]);
  });

  it('Is the team coping: team load (on Today), Manpower and Money in the ADR’s order, Money only where the engine gives it', () => {
    expect(tabs('head', 'people')).toEqual([
      ['Team load', '/analytics/today'],
      [en['analytics.screen.a4-manpower'], '/analytics/breakdowns?screen=a4-manpower'],
      [en['analytics.screen.money-matters'], '/analytics/cost'],
    ]);
    expect(tabs('supervisor', 'people')?.map(([, to]) => to)).not.toContain('/analytics/cost');
  });

  it('opens each question on a page of its own: Is the team coping opens Manpower, not Today', () => {
    expect(rail('head').map((item) => item.href)).toEqual([
      '/analytics/today',
      '/analytics/breakdowns?screen=a3-mttr-mtbf',
      '/analytics/machines',
      '/analytics/breakdowns?screen=a4-manpower',
      '/analytics/reports',
      '/desk',
    ]);
  });

  it('How the month went: Monthly, Annual, the PM calendar, the forecast scorecard and the lab', () => {
    expect(tabs('head', 'reports')?.map(([, to]) => to)).toEqual([
      '/analytics/reports',
      '/analytics/reports?screen=annual-report',
      '/analytics/pm',
      '/analytics/forecast-scorecard',
      '/analytics/forecast-scorecard?screen=forecast-lab',
    ]);
  });

  it('points every entry at a route the app serves, and marks a tab on its own page', () => {
    for (const section of SECTIONS)
      for (const tab of section.tabs) {
        const [path = '', query = ''] = tab.to.split('?');
        expect(locate(path, query), tab.to).not.toBeNull();
      }
    expect(locate('/analytics/breakdowns', 'screen=a4-manpower')?.section.id).toBe('people');
    expect(locate('/analytics/forecast-scorecard', '')?.section.id).toBe('reports');
  });
});

describe('a page the ADR folds has no entry of its own, and stays reachable', () => {
  const folded = [
    '/analytics/today/action-center',
    '/analytics/today?screen=team-focus',
    '/analytics/breakdowns?screen=a1-bd-pm',
    '/analytics/breakdowns?screen=a2-category-cell',
    '/analytics/breakdowns?screen=shift-kpis',
  ];

  it('is not a tab', () => {
    const all = SECTIONS.flatMap((section) => section.tabs.map((tab) => tab.to));
    for (const to of folded) expect(all, to).not.toContain(to);
  });

  it('is still found by the search, under the question it answers', () => {
    const pages = paletteEntries(searchEntries(sectionsFor('head')), english);
    const find = (query: string) => filterEntries(pages, query).map((row) => row.to);
    expect(find('pm')).toContain('/analytics/breakdowns?screen=a1-bd-pm');
    expect(find('category')).toContain('/analytics/breakdowns?screen=a2-category-cell');
    expect(find('shift')).toContain('/analytics/breakdowns?screen=shift-kpis');
    expect(pages.find((p) => p.to.endsWith('a1-bd-pm'))?.hint).toBe('Screen in Why machines stop');
  });

  it('lists a page once even when it is both a tab and a screen of a group', () => {
    const manpower = searchEntries(sectionsFor('head')).filter(
      (entry) => entry.to === '/analytics/breakdowns?screen=a4-manpower' && entry.section !== null,
    );
    expect(manpower).toEqual([
      {
        to: '/analytics/breakdowns?screen=a4-manpower',
        name: 'analytics.screen.a4-manpower',
        section: 'ashell.question.team',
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

  it('lets the search open the checklist for a reader, not for a login refused the figures', () => {
    expect(searchEntries(sectionsFor('head')).map((e) => e.to)).toContain(CHECKLIST_PATH);
    expect(searchEntries(sectionsFor('operator')).map((e) => e.to)).toEqual(['/analytics/guide']);
  });

  it('draws the links in the header, after the title and before the alerts', () => {
    const markup = renderToStaticMarkup(
      createElement(Shell, {
        nav: rail('head'),
        title: 'Today',
        links: headerLinks(null, 'head', 7, english),
        children: null,
      }),
    );
    const header = markup.slice(markup.indexOf('<header'), markup.indexOf('</header>'));
    const at = (needle: string) => header.indexOf(needle);
    expect(at('7 records to fix')).toBeGreaterThan(at('Today'));
    expect(at('href="/analytics/guide"')).toBeGreaterThan(at('7 records to fix'));
    expect(at('aria-label="Guide"')).toBeGreaterThan(0);
    expect(at('v2-alerts')).toBeGreaterThan(at('href="/analytics/guide"'));
    expect(markup.slice(markup.indexOf('<nav'), markup.indexOf('</nav>'))).not.toContain(
      'href="/analytics/guide"',
    );
  });
});
