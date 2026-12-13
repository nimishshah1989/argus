import { describe, expect, it } from 'vitest';
import { searchEntries, sectionsFor } from '../analytics/shell/shell-data.js';
import { ACTION_CENTER_PATH } from '../analytics/groups.js';
import { TEAM_FOCUS_PATH } from './dashboard/banners.js';

/**
 * Pages folded into Today (ADR 0072 decision 3) lost their menu tab but keep their routes: the search still opens
 * them, under "What needs me now", for a login that reads the figures (docs/design/v2/scope/menu.md).
 */
describe('the search still finds the pages folded into Today', () => {
  it('lists Action Center and Team Focus for a head', () => {
    const entries = searchEntries(sectionsFor('head'));
    for (const to of [ACTION_CENTER_PATH, TEAM_FOCUS_PATH])
      expect(entries.find((e) => e.to === to)?.section).toBe('ashell.question.now');
  });

  it('lists neither for a login refused the figures', () => {
    const tos = searchEntries(sectionsFor('operator')).map((e) => e.to);
    expect(tos).not.toContain(ACTION_CENTER_PATH);
    expect(tos).not.toContain(TEAM_FOCUS_PATH);
  });
});
