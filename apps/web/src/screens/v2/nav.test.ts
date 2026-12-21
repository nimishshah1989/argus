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
    // The Desk opens on Mine (Bhaven row 78); the plant head has no Mine and opens on Open.
    for (const role of ['technician', 'supervisor', 'head', 'admin', undefined])
      expect(rail(role).at(-1), String(role)).toMatchObject({ label: 'Desk', href: '/desk/mine' });
    expect(rail('plant_head').at(-1)).toMatchObject({ label: 'Desk', href: '/desk' });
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
    // Chat (ADR 0126) sits after the floor for an operator; the TV board reads no chats.
    const floorRail = (role: string) => rail(role).map(({ label, href }) => ({ label, href }));
    expect(floorRail('operator')).toEqual([
      { label: 'Floor', href: '/floor' },
      { label: 'Chat', href: '/chat' },
      { label: 'Live board', href: '/desk/board' },
    ]);
    expect(floorRail('board')).toEqual([
      { label: 'Floor', href: '/floor' },
      { label: 'Live board', href: '/desk/board' },
    ]);
  });

  it('marks the section you are on, and names the entries in the floor’s words, then the desk', () => {
    // ADR 0086: seven floor words; the Guide is not on the rail. ADR 0230: the top menu's order, each grouped item
    // (Spares under Machines, Park for later under Reports) right after its parent.
    const items = rail('head');
    expect(items.filter((item) => item.current).map((item) => item.id)).toEqual(['machines']);
    expect(items.map((item) => item.label)).toEqual([
      'Today',
      'Breakdowns',
      'Machines',
      'Spares',
      'PM',
      'Team',
      'Reports',
      'Park for later',
      'Chat',
      'Desk',
    ]);
    expect(items.filter((item) => item.under).map((item) => [item.id, item.under])).toEqual([
      ['spares', 'machines'],
      ['park', 'reports'],
    ]);
  });
});

describe('the search over the pages', () => {
  it('finds a screen inside a section by its name, and says where it sits', () => {
    expect(find('head', 'mttr')).toEqual(['/analytics/breakdowns?screen=a3-mttr-mtbf']);
    const rows = paletteEntries(searchEntries(sectionsFor('head')), english);
    const row = filterEntries(rows, 'mttr')[0];
    expect(row?.text).toBe('MTTR and MTBF');
    expect(row?.hint).toBe('Screen in Breakdowns');
    expect(rows.find((entry) => entry.text === 'Breakdowns')?.hint).toBe('Section');
  });

  it('lists money only to a login that may read it', () => {
    expect(find('head', 'money')).toContain('/analytics/cost');
    expect(find('supervisor', 'money')).not.toContain('/analytics/cost');
  });

  it('offers a login the engine refuses the Guide and nothing else', () => {
    expect(find('operator', '')).toEqual(['/analytics/guide']);
  });
});
