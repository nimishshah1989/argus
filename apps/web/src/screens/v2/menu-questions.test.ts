import { describe, expect, it } from 'vitest';
import { en, gu } from '@uptimo/shared/i18n';
import { filterEntries } from '../../ui/v2/palette-match.js';
import { CHECKLIST_PATH } from '../analytics/groups.js';
import { SECTIONS, locate, searchEntries, sectionsFor } from '../analytics/shell/shell-data.js';
import { navItems, paletteEntries } from './nav.js';

/**
 * The menu of five questions (ADR 0069 decision 5, UX-RULES 8a/8b, wireframe S01): the rail names five questions, each
 * section's tabs are the pages the ADR lists for it, and a page the ADR folds into another has no entry of its own but
 * stays reachable. The Guide and the Data checklist stay where they were (the last rail entry, a tab of Today) until the
 * kit's header, a plan-only file, can hold them.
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
  it('names them in the ADR’s words and order, then the Guide and the desk', () => {
    expect(rail('head').map((item) => item.label)).toEqual([
      'What needs me now',
      'Why machines stop',
      'Which machines hurt',
      'Is the team coping',
      'How the month went',
      'Guide',
      'Desk',
    ]);
  });

  it('marks the question a page answers', () => {
    expect(navItems('people', 'head', (key) => english(key)).find((i) => i.current)?.label).toBe(
      'Is the team coping',
    );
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
  it('What needs me now is Today (Action Center and Team Focus fold into it), with the Data checklist for now', () => {
    expect(tabs('head', 'today')).toEqual([
      ['Today', '/analytics/today'],
      ['Data checklist', CHECKLIST_PATH],
    ]);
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

  it('Is the team coping: Manpower, team load (on Today) and Money, Money only where the engine gives it', () => {
    expect(tabs('head', 'people')).toEqual([
      [en['analytics.screen.a4-manpower'], '/analytics/breakdowns?screen=a4-manpower'],
      ['Team load', '/analytics/today'],
      [en['analytics.screen.money-matters'], '/analytics/cost'],
    ]);
    expect(tabs('supervisor', 'people')?.map(([, to]) => to)).not.toContain('/analytics/cost');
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
