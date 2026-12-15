import { describe, expect, it } from 'vitest';
import { sectionsFor } from './shell-data.js';

const tabs = (role: string, grants?: readonly string[] | null) =>
  sectionsFor(role, grants)
    .flatMap((s) => s.tabs)
    .map((t) => t.to);

describe('the Manpower planner tab follows the plant access map', () => {
  it('shows when the login holds planner.view, or when no grants are known', () => {
    expect(tabs('head', ['planner.view'])).toContain('/analytics/planner');
    expect(tabs('head')).toContain('/analytics/planner');
    expect(tabs('head', null)).toContain('/analytics/planner');
  });

  it('hides when the plant took planner.view from the login', () => {
    expect(tabs('head', ['analytics.view'])).not.toContain('/analytics/planner');
  });
});
