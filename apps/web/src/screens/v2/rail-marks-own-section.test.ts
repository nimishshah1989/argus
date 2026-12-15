// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { locate } from '../analytics/shell/shell-data.js';
import { LIVE_ENTRIES } from './live.js';
import { routeOf, type LiveEntry } from './live-frame.js';
import { PM_CALENDAR_ENTRY } from './pm-calendar/Page.js';

/**
 * The rail marks the section a page says it is in. A page that names another section than its own route sits under
 * lights the wrong menu entry, so clicking PM looked like it did nothing: the page opened and Team stayed marked.
 */
const sectionOfRoute = (entry: LiveEntry) => {
  const { pathname, search } = routeOf(entry);
  return locate(pathname, search)?.section.id;
};

describe('a live page marks its own menu entry', () => {
  it('the PM calendar marks PM, not Team', () => {
    expect(PM_CALENDAR_ENTRY.section).toBe('pm');
    expect(sectionOfRoute(PM_CALENDAR_ENTRY)).toBe('pm');
  });

  it('every live page names the section its route sits under', () => {
    for (const entry of LIVE_ENTRIES)
      expect(entry.section, `${entry.group}/${entry.screen}`).toBe(sectionOfRoute(entry));
  });
});
