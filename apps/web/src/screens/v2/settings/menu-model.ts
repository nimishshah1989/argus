import type { PlantGroup, PlantPage, PlantPageSpec } from './pages.js';

/**
 * The Settings menu (29 Dec 2026): each row is an entry, a page with its related pages as tabs (`tabOf`). An entry is
 * listed when this login may open any of its pages, and its row opens the first of them. Old addresses stay, so a
 * link to a tab opens that tab with its entry marked.
 */
export type Entry = { head: PlantPageSpec; tabs: PlantPageSpec[] };

export function entriesOf(pages: readonly PlantPageSpec[], group: PlantGroup): Entry[] {
  const mine = pages.filter((p) => p.group === group);
  const heads = mine.filter((p) => !p.tabOf && p.inMenu !== false);
  const entries = heads.map((head) => ({
    head,
    tabs: [head, ...mine.filter((p) => p.tabOf === head.page)],
  }));
  // A tab this login may open whose head it may not (People's "Who sees what" for a login without People): its own row.
  const orphans = mine.filter((p) => p.tabOf && !heads.some((h) => h.page === p.tabOf));
  return [...entries, ...orphans.map((p) => ({ head: p, tabs: [p] }))];
}

/** The entry a page belongs to, among the pages this login may open. */
export function entryOf(pages: readonly PlantPageSpec[], page: PlantPage): Entry | null {
  const spec = pages.find((p) => p.page === page);
  if (!spec) return null;
  return entriesOf(pages, spec.group).find((e) => e.tabs.some((t) => t.page === page)) ?? null;
}

/** Lower case, accents and punctuation gone, so "SLA" finds "Severity and SLA" and "pm" finds "PM plans". */
const loose = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Every word typed must appear in the entry's words: its name, its tabs' names, or what each page does. */
export function matches(words: readonly string[], typed: string): boolean {
  const want = loose(typed).split(' ').filter(Boolean);
  if (want.length === 0) return true;
  const have = loose(words.join(' '));
  return want.every((w) => have.includes(w));
}
