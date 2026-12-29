import { describe, expect, it } from 'vitest';
import { en, gu } from '@uptimo/shared/i18n';
import { ANALYTICS_GROUPS } from '../groups.js';
import { SECTIONS, locate, place, searchEntries, sectionsFor } from './shell-data.js';

const names = (role: string | undefined) => sectionsFor(role).map((section) => section.id);
const tabsOf = (role: string, id: string) =>
  sectionsFor(role)
    .find((section) => section.id === id)
    ?.tabs.map((tab) => tab.to);

describe('the shell menu', () => {
  it('has the seven entries of ADR 0086, Park for later (Bhaven’s review) and the Guide', () => {
    expect(
      SECTIONS.filter((section) => section.id !== 'guide').map((section) => section.id),
    ).toEqual(['today', 'machines', 'problems', 'pm', 'spares', 'people', 'reports', 'park']);
    expect(SECTIONS.at(-1)?.id).toBe('guide');
  });

  it('puts every analytics route under a section, so no screen is unreachable', () => {
    for (const group of ANALYTICS_GROUPS) {
      const found = locate(`/analytics/${group.id}`, '');
      expect(found, group.id).not.toBeNull();
    }
    // Bhaven's review row 26 sent the Data checklist to Park for later; it marks Today since Park left the menu
    // (ADR 0320), and Settings, Records lists it.
    expect(locate('/analytics/today/checklist', '')?.section.id).toBe('today');
    expect(locate('/analytics/today/dashboards', '')?.section.id).toBe('today');
    expect(locate('/analytics/emergencies', '')?.section.id).toBe('today');
    expect(locate('/analytics/park', '')?.section.id).toBe('park');
    expect(locate('/analytics/today/action-center', '')?.section.id).toBe('today');
    expect(locate('/analytics/machines/abc', '')?.section.id).toBe('machines');
  });

  it('names every label in both catalogues', () => {
    for (const section of SECTIONS)
      for (const key of [section.label, ...section.tabs.map((tab) => tab.label)]) {
        expect(en[key], key).toBeTruthy();
        expect(Object.keys(gu), key).toContain(key);
      }
  });
});

/** Every entry that has a page: Spares has none until its screens land, so it is not drawn (ADR 0086). */
const DRAWN = SECTIONS.filter((section) => section.tabs.length > 0).map((section) => section.id);

describe('which sections a login sees', () => {
  it('shows a head and an admin all of them, and a plant head all but Park for later', () => {
    for (const role of ['head', 'admin']) expect(names(role), role).toEqual(DRAWN);
    expect(names('plant_head')).toEqual(DRAWN.filter((id) => id !== 'park'));
    expect(names('supervisor')).not.toContain('park');
  });

  it('keeps money from a supervisor but not the rest of Reports, and gives Team Manpower and PM the PM calendar', () => {
    // ADR 0078 decisions 2 to 4, as ADR 0086 re-homes them: Money under Reports, money roles only; Team load stays on Today.
    expect(names('supervisor')).toContain('people');
    expect(tabsOf('supervisor', 'people')).toEqual([
      '/analytics/breakdowns?screen=a4-manpower',
      '/analytics/planner',
      '/analytics/work-flow',
      // ADR 0340: Floor phones, for `floor.view` (a supervisor holds it).
      '/analytics/floor-phones',
    ]);
    expect(tabsOf('supervisor', 'pm')).toEqual([
      '/analytics/pm-dates',
      '/analytics/pm',
      '/analytics/pm-analytics',
    ]);
    // Money moved into the Breakdown explorer's row (Bhaven's review row 65), still for money roles only.
    expect(tabsOf('supervisor', 'problems')).not.toContain('/analytics/cost');
    expect(tabsOf('head', 'problems')).toContain('/analytics/cost');
  });

  it('gives a login the engine refuses the Guide alone', () => {
    for (const role of ['board', 'operator', 'technician'])
      expect(names(role), role).toEqual(['guide']);
  });

  it('shows everything while the role is still loading', () => {
    expect(names(undefined)).toEqual(DRAWN);
  });
});

describe('which tab a page marks', () => {
  it('marks Team focus and the Action Center as tabs of What needs me now, and the inbox on the bare route', () => {
    // ADR 0078 decision 2: Today (the inbox), Action Center (nudges), Team Focus (owners).
    expect(locate('/analytics/today', 'screen=team-focus')?.tab.to).toBe(
      '/analytics/today?screen=team-focus',
    );
    expect(locate('/analytics/today/action-center', '')?.tab.to).toBe(
      '/analytics/today/action-center',
    );
    expect(locate('/analytics/today', '')?.tab.to).toBe('/analytics/today');
    expect(locate('/analytics/today', 'drill=machine%3Aa')?.tab.to).toBe('/analytics/today');
  });

  it('knows no page outside the map', () => {
    expect(locate('/desk', '')).toBeNull();
  });
});

describe('the search entries', () => {
  it('lists each section, its tabs and the screens inside a group page', () => {
    const entries = searchEntries(sectionsFor('head'));
    const to = entries.map((entry) => entry.to);
    expect(to).toContain('/analytics/breakdowns');
    expect(to).toContain('/analytics/breakdowns?screen=a3-mttr-mtbf');
    expect(to).toContain('/analytics/pm');
    expect(to).toContain('/analytics/cost');
    expect(searchEntries(sectionsFor('supervisor')).map((entry) => entry.to)).not.toContain(
      '/analytics/cost',
    );
  });
});

describe('the forecast tabs', () => {
  it('puts Bottleneck and the Forecast Lab in the Breakdown explorer, as Bhaven listed them (review rows 64, 65)', () => {
    expect(tabsOf('head', 'reliability')).toBeUndefined();
    expect(tabsOf('head', 'problems')).toContain('/analytics/forecast-scorecard');
    expect(tabsOf('head', 'problems')).toContain(
      '/analytics/forecast-scorecard?screen=forecast-lab',
    );
    expect(tabsOf('head', 'machines')).not.toContain('/analytics/forecast-scorecard');
    expect(locate('/analytics/forecast-scorecard', '')?.section.id).toBe('problems');
    expect(locate('/analytics/forecast-scorecard', 'screen=a9-bottleneck-forecast')?.tab.to).toBe(
      '/analytics/forecast-scorecard',
    );
    expect(locate('/analytics/forecast-scorecard', 'screen=forecast-lab')?.tab.to).toBe(
      '/analytics/forecast-scorecard?screen=forecast-lab',
    );
  });
});

describe('the reports tabs', () => {
  it('has Monthly and Annual; Money and Forecast moved to the Breakdown explorer (review row 65)', () => {
    expect(tabsOf('head', 'reports')).toEqual([
      '/analytics/reports',
      '/analytics/reports?screen=annual-report',
    ]);
    expect(locate('/analytics/reports', '')?.tab.to).toBe('/analytics/reports');
    expect(locate('/analytics/reports', 'screen=annual-report')?.tab.to).toBe(
      '/analytics/reports?screen=annual-report',
    );
  });
});

describe('the explorer tab', () => {
  it('is the tab of all four explorer routes (ADR 0078 decision 2), each of its items marking it (row 59)', () => {
    for (const screen of ['a3-mttr-mtbf', 'a1-bd-pm', 'a2-category-cell', 'shift-kpis'])
      expect(
        place(sectionsFor('head'), '/analytics/breakdowns', `screen=${screen}`).tab?.label,
        screen,
      ).toBe('ashell.tab.explorer');
    expect(
      place(sectionsFor('head'), '/analytics/breakdowns', 'screen=a2-category-cell&part=cell').sub
        ?.label,
    ).toBe('review.explorer.item.cell');
    expect(locate('/analytics/breakdowns', '')?.tab.label).toBe('analytics.screen.breakdown-log');
  });
});

describe('a page the login may not open', () => {
  it('is not marked or headed as the Money page for a supervisor', () => {
    const shown = place(sectionsFor('supervisor'), '/analytics/cost', '');
    expect(shown.tab).toBeNull();
    expect(shown.section.id).toBe('today');
    expect(place(sectionsFor('head'), '/analytics/cost', '').sub?.to).toBe('/analytics/cost');
    expect(place(sectionsFor('board'), '/analytics/machines', '').section.id).toBe('guide');
  });
});
