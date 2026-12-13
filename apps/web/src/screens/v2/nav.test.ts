import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import type { MessageKey } from '@uptimo/shared/i18n';
import { filterEntries } from '../../ui/v2/palette-match.js';
import { searchEntries, sectionsFor } from '../analytics/shell/shell-data.js';
import { navItems, paletteEntries } from './nav.js';

const say =
  (catalogue: Record<string, string>) => (key: MessageKey, values?: Record<string, string>) =>
    (catalogue[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) => values?.[name] ?? '');
const english = say(en);
const rail = (role: string | undefined) => navItems('machines', role, (key) => english(key));
const find = (role: string | undefined, query: string, t = english) =>
  filterEntries(paletteEntries(searchEntries(sectionsFor(role)), t), query).map((row) => row.to);

describe('the rail', () => {
  it('ends with the way out to the desk for a login that may work there', () => {
    for (const role of ['technician', 'supervisor', 'head', 'plant_head', 'admin', undefined])
      expect(rail(role).at(-1), String(role)).toMatchObject({ label: 'Desk', href: '/desk' });
  });

  it('shows no desk link to a login that has no desk, and no Guide: the Guide is the header’s "?"', () => {
    // ADR 0072 decision 5: the Guide and the Data checklist leave the menu for the header.
    for (const role of ['operator', 'board']) {
      const hrefs = rail(role).map((item) => item.href);
      expect(hrefs, role).not.toContain('/desk');
      expect(hrefs, role).not.toContain('/analytics/guide');
    }
  });

  it('never leaves the floor logins with an empty rail: the floor and the live board', () => {
    // Moving the Guide to the header (ADR 0072) left operator and board with nothing on the rail.
    for (const role of ['operator', 'board'])
      expect(
        rail(role).map(({ label, href }) => ({ label, href })),
        role,
      ).toEqual([
        { label: 'Floor', href: '/floor' },
        { label: 'Live board', href: '/desk/board' },
      ]);
  });

  it('marks the section you are on, and asks the five questions in the ADR’s order, then the desk', () => {
    // ADR 0072 decision 5: the menu of five questions; the Guide is not on the rail.
    const items = rail('head');
    expect(items.filter((item) => item.current).map((item) => item.id)).toEqual(['machines']);
    expect(items.map((item) => item.label)).toEqual([
      'What needs me now',
      'Why machines stop',
      'Which machines hurt',
      'Is the team coping',
      'How the month went',
      'Desk',
    ]);
  });
});

describe('the search over the pages', () => {
  it('finds a screen inside a section by its name, and says where it sits', () => {
    expect(find('head', 'mttr')).toEqual(['/analytics/breakdowns?screen=a3-mttr-mtbf']);
    const rows = paletteEntries(searchEntries(sectionsFor('head')), english);
    const row = filterEntries(rows, 'mttr')[0];
    expect(row?.text).toBe('MTTR and MTBF');
    expect(row?.hint).toBe('Screen in Why machines stop');
    expect(rows.find((entry) => entry.text === 'Why machines stop')?.hint).toBe('Section');
  });

  it('lists money only to a login that may read it', () => {
    expect(find('head', 'money')).toContain('/analytics/cost');
    expect(find('supervisor', 'money')).not.toContain('/analytics/cost');
  });

  it('offers a login the engine refuses the Guide and nothing else', () => {
    expect(find('operator', '')).toEqual(['/analytics/guide']);
  });
});
