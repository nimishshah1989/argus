import { describe, expect, it } from 'vitest';
import { PLANT_GROUPS, PLANT_PAGES } from './pages.js';
import { entriesOf, entryOf, matches } from './menu-model.js';

const pagesOf = (entries: ReturnType<typeof entriesOf>) =>
  entries.map((e) => e.tabs.map((t) => t.page));

describe('Settings menu by what people do (29 Dec)', () => {
  it('lists each heading with its pages as tabs, and no page twice', () => {
    expect(pagesOf(entriesOf(PLANT_PAGES, 'plant'))).toEqual([
      ['setup'],
      ['company', 'analytics-profile'],
    ]);
    expect(pagesOf(entriesOf(PLANT_PAGES, 'machines'))).toEqual([
      ['machines', 'groups'],
      ['registers'],
    ]);
    expect(pagesOf(entriesOf(PLANT_PAGES, 'pm'))).toEqual([['pm-types', 'pm-plans']]);
    expect(pagesOf(entriesOf(PLANT_PAGES, 'upkeep'))).toEqual([
      ['ladder'],
      ['glossary', 'fault-learning'],
    ]);
    expect(pagesOf(entriesOf(PLANT_PAGES, 'people'))).toEqual([
      ['people', 'logins', 'access'],
      ['shifts', 'roster'],
      ['approvals'],
      ['travel-rates'],
    ]);
    const all = PLANT_GROUPS.flatMap((g) =>
      entriesOf(PLANT_PAGES, g).flatMap((e) => e.tabs.map((t) => t.page)),
    );
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(PLANT_PAGES.length);
  });

  it('marks the entry of a tab opened by its old address', () => {
    expect(entryOf(PLANT_PAGES, 'roster')?.head.page).toBe('shifts');
    expect(entryOf(PLANT_PAGES, 'audit-pack')?.head.page).toBe('audit');
  });

  it('gives a tab its own row when this login may not open its entry', () => {
    const noPeople = PLANT_PAGES.filter((p) => p.page !== 'people' && p.page !== 'logins');
    expect(pagesOf(entriesOf(noPeople, 'people'))).toContainEqual(['access']);
  });

  it('finds a setting by any word of its name or what it does', () => {
    expect(matches(['Shifts and duty roster', 'Shifts', 'Duty roster'], 'roster')).toBe(true);
    expect(matches(['Severity and SLA'], 'sla')).toBe(true);
    expect(matches(['Escalation ladder', 'Who is told, and when'], 'who told')).toBe(true);
    expect(matches(['Lists'], 'roster')).toBe(false);
  });
});
