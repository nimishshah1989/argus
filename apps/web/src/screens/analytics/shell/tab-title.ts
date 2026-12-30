import type { MessageKey } from '@uptimo/shared/i18n';
import { locate, type ShellTab } from './shell-data.js';

/**
 * The words of the tab that opened this page, when the page's own title says something else (Nimish, 30 Dec 2026:
 * a page is called what its button calls it). Only a tab the row draws counts: a section with one page draws no row
 * (Today, Spares), and a hidden tab draws nothing unless it sits in the Breakdown explorer's second row. A page under
 * a tab's route (one machine's page under Machines) keeps its own title. The explorer opens on MTTR and MTBF, the item
 * its second row marks, so that page keeps that name, as the Breakdowns entry opens on the Breakdown log.
 */
export function tabWords(pathname: string, search: string): MessageKey | null {
  const found = locate(pathname, search);
  if (!found) return null;
  const { section } = found;
  // The Breakdown explorer and its first item share an address: the page is the item the second row marks.
  const tab = section.tabs.find((t) => t.under && t.to === found.tab.to) ?? found.tab;
  if (!isTabPage(tab, pathname, search)) return null;
  if (tab.under) return tab.label;
  const drawn = section.tabs.filter((t) => !t.hidden);
  return tab.hidden || drawn.length < 2 ? null : tab.label;
}

/**
 * Whether the page is the tab's own page. A group page holds other screens at its own address (the Fix Finder under
 * the Breakdown log): each keeps its name. Any other page ignores a stray ?screen= (an old PM link opens Planned work).
 */
function isTabPage(tab: ShellTab, pathname: string, search: string): boolean {
  const [path = '', query = ''] = tab.to.split('?');
  if (path !== pathname) return false;
  const screen = new URLSearchParams(search).get('screen');
  return !tab.group || !screen || new URLSearchParams(query).get('screen') === screen;
}

/** The header's title: the tab's words when the page's own title does not already hold them ("Monthly report" for Monthly). */
export function titleFor(own: string, words: string | null): string {
  if (!words) return own;
  return own.toLowerCase().includes(words.toLowerCase()) ? own : words;
}
