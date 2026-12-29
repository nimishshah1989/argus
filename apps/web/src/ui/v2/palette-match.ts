import { searchRank } from '@uptimo/domain/search';

/**
 * One thing the search can open: where it goes, what it is called, what kind it is, and the words a typed query is
 * held against. `group` is the heading a found thing is listed under ("Machines"); the app's own pages carry none.
 */
export type PaletteEntry = {
  to: string;
  text: string;
  hint: string;
  match: string;
  group?: string;
};

/** What the search asks the plant for as the reader types: the machines, tickets and people that match, best first. */
export type PaletteFind = (query: string) => Promise<PaletteEntry[]>;

/**
 * The entries a typed query keeps: every entry, in order, for a blank query; else those that match the way every
 * Uptimo search does (ADR 0353): words in any order, a small typing mistake allowed, the best match first.
 */
export function filterEntries(entries: readonly PaletteEntry[], query: string): PaletteEntry[] {
  return searchRank(entries, query, (entry) => [entry.text, entry.match]);
}
