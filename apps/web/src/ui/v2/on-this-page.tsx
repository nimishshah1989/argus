/* eslint-disable i18next/no-literal-string -- icon names and typed unions only; every visible word comes in as a prop or t() */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './icons.js';
import { reducedMotion } from './motion.js';

/** One titled part of a page: its heading's anchor (`#id`) and its title. */
export type PageSection = { id: string; title: string };

/** A page needs an index only from this many sections (ADR 0061): fewer, and nothing shows. */
export const MIN_SECTIONS = 3;

/** A heading's anchor: its words, lower case, joined by hyphens ("Repeat offenders" → "repeat-offenders"). */
export const slug = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'section';

/**
 * The page's sections, in order: every `h2` inside `root` (a `SectionHead`, a `Panel`, a table's or a chart card's
 * title), except one inside a form or a live message. A title is listed once, at its first heading (a chart and the
 * table under it share one entry, ADR 0065). Each listed heading is marked `data-section` with its anchor, made unique.
 * No per-screen work: whatever the kit titles is in the index.
 */
export function sectionsIn(root: ParentNode): PageSection[] {
  const used = new Map<string, number>();
  const listed = new Set<string>();
  return [...root.querySelectorAll<HTMLElement>('h2')].flatMap((h) => {
    const title = h.textContent?.trim() ?? '';
    if (!title || h.closest('form, [role="alert"], [role="status"], [role="dialog"]')) return [];
    if (listed.has(title)) return [];
    listed.add(title);
    const base = slug(title);
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    const id = n === 1 ? base : `${base}-${n}`;
    if (h.dataset.section !== id) h.dataset.section = id;
    return [{ id, title }];
  });
}

const headingOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-section="${CSS.escape(id)}"]`);

/** Scroll to a section, focus its heading (so the keyboard carries on from there) and put it in the address. */
export function jumpTo(id: string): void {
  const h = headingOf(id);
  if (!h) return;
  h.scrollIntoView?.({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
  h.focus({ preventScroll: true });
  window.history.replaceState(window.history.state, '', `#${id}`);
}

/**
 * The sections the reader can see: none inside a closed fold (ADR 0075). An issues-first page keeps its tables in
 * "All the numbers", closed (ADR 0072), so its index names only the open parts until the reader opens the fold.
 */
export const openSections = (
  sections: PageSection[],
  find: (id: string) => Pick<Element, 'closest'> | null = headingOf,
): PageSection[] => sections.filter((s) => !find(s.id)?.closest('details:not([open])'));

/** Draws again whenever a fold on the page opens or closes (`toggle` does not bubble, so it is caught on the way down). */
function useFolds(): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    document.addEventListener('toggle', bump, true);
    return () => document.removeEventListener('toggle', bump, true);
  }, []);
}

const same = (a: PageSection[], b: PageSection[]) =>
  a.length === b.length && a.every((s, i) => s.id === b[i]?.id && s.title === b[i]?.title);

/** How long a linked section is held at the top while the page above it still renders (charts, tables). */
const SETTLE_MS = 3000;

/**
 * Lands on a linked section and keeps it there while the page settles: a chart or table above it that renders after
 * the heading appears pushes it down, and one below it that has not rendered yet leaves the page too short to scroll
 * to it (a pasted link landed 347 px low). Every resize of the page re-aligns it until the reader moves the page
 * (scrolls by wheel, scrollbar or keys, touches it), or `SETTLE_MS` passes. Returns the function that ends it early, which says whether it was still holding.
 */
function holdOn(root: HTMLElement, id: string): () => boolean {
  let at = { y: 0, height: 0 };
  const align = () => {
    headingOf(id)?.scrollIntoView?.({ block: 'start' });
    at = { y: window.scrollY, height: document.documentElement.scrollHeight };
  };
  align();
  if (typeof ResizeObserver === 'undefined') return () => false;
  let holding = true;
  const sizes = new ResizeObserver(align);
  // The page itself, not only the screen: rows that load below the heading make the page long enough to scroll to it.
  sizes.observe(root);
  sizes.observe(document.documentElement);
  // The reader's scroll (scrollbar, assistive tech) moves the page while its height stays put. One that comes with a
  // change of height is the browser's (clamping, scroll anchoring); the resize re-aligns it.
  const scrolled = () => {
    const { scrollY } = window;
    const { scrollHeight } = document.documentElement;
    if (scrollHeight === at.height && Math.abs(scrollY - at.y) > MOVED_PX) stop();
  };
  const stop = () => {
    holding = false;
    sizes.disconnect();
    window.clearTimeout(timer);
    window.removeEventListener('scroll', scrolled);
    for (const type of READER_MOVES) window.removeEventListener(type, stop);
  };
  const timer = window.setTimeout(stop, SETTLE_MS);
  window.addEventListener('scroll', scrolled, { passive: true });
  for (const type of READER_MOVES)
    window.addEventListener(type, stop, { passive: true, once: true });
  return () => {
    const was = holding;
    stop();
    return was;
  };
}

/** What the reader does to move the page themselves; any of them ends `holdOn`. */
const READER_MOVES = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

/** How far the page may move on a scroll before `holdOn` takes it as the reader's own. */
const MOVED_PX = 8;

/**
 * The sections of the page under `root`, kept up to date as the page renders (a table loads, a fold opens). The first
 * time a section named by the address's `#hash` appears, the page scrolls to it, so a link to a section works. Only
 * the hash the page opened with or a followed link set: one written later by `jumpTo` has already scrolled.
 */
export function useSections(root: RefObject<HTMLElement | null>, off = false): PageSection[] {
  const [sections, setSections] = useState<PageSection[]>([]);
  const landed = useRef(false);
  const arrived = useRef<string | undefined>(undefined);
  useEffect(() => {
    const el = root.current;
    if (!el || off) return;
    let hold: (() => boolean) | undefined;
    arrived.current ??= window.location.hash;
    const read = () => {
      const now = sectionsIn(el);
      setSections((was) => (same(was, now) ? was : now));
      const want = decodeURIComponent((arrived.current ?? '').slice(1));
      if (!landed.current && want && now.some((s) => s.id === want)) {
        landed.current = true;
        hold = holdOn(el, want);
      }
    };
    // A link followed on the page (not `jumpTo`, whose `replaceState` fires no `hashchange`) lands like one opened.
    const followed = () => {
      hold?.();
      arrived.current = window.location.hash;
      landed.current = false;
      read();
    };
    read();
    const watch = new MutationObserver(read);
    watch.observe(el, { childList: true, subtree: true, characterData: true });
    window.addEventListener('hashchange', followed);
    return () => {
      watch.disconnect();
      window.removeEventListener('hashchange', followed);
      // Cut short with the effect (unmount, or StrictMode's trial run): not landed yet, so the next run lands again.
      if (hold?.()) landed.current = false;
    };
  }, [root, off]);
  return off ? [] : sections;
}

/**
 * The two-zone rule (DESIGN.md): the floor, the desk (board, TV, ticket) and settings never change order, position or
 * words, so they get no index; only the analytics zone does.
 */
export const fixedZone = (path: string): boolean => /^\/(desk|floor|settings)(\/|$)/.test(path);

/** Below the sticky header, the line a section must pass to be the one being read. */
const READ_LINE = 120;

/** The section being read: the last whose heading has scrolled up past the reading line (the first, at the top). */
export function useCurrent(sections: PageSection[]): string | undefined {
  const [current, setCurrent] = useState<string>();
  useEffect(() => {
    if (sections.length === 0) return;
    const spy = () => {
      let at = sections[0]?.id;
      for (const s of sections) {
        const h = headingOf(s.id);
        // A heading in a closed fold has no box (its top reads 0), so it never counts as read (ADR 0075).
        if (h && !h.closest('details:not([open])') && h.getBoundingClientRect().top <= READ_LINE)
          at = s.id;
      }
      setCurrent(at);
    };
    spy();
    window.addEventListener('scroll', spy, { passive: true });
    return () => window.removeEventListener('scroll', spy);
  }, [sections]);
  return current;
}

/**
 * "On this page" (ADR 0061, Nimish 26 Nov: "it will be so hard for someone to even remember where is what"): on a
 * wide screen a sticky rail at the right listing the page's sections, the one being read marked; on a phone (or with
 * the drawer open) a compact jump menu at the top of the page. Each entry scrolls to its section and puts it in the
 * address. It names only the sections outside a closed fold (ADR 0075); with fewer than `MIN_SECTIONS` of those it shows
 * neither.
 */
export function OnThisPage({
  sections: all,
  current,
  place,
}: {
  sections: PageSection[];
  current?: string;
  place: 'rail' | 'jump';
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  useFolds();
  const sections = openSections(all);
  if (sections.length < MIN_SECTIONS) return null;
  const name = t('ashell.onPage.title');
  if (place === 'jump')
    return (
      <div className="v2-onpage-jump">
        <button
          type="button"
          className="v2-btn v2-btn-ghost"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        >
          {name}
          <Icon name="chevronDown" size={14} />
        </button>
        {open ? (
          <nav className="v2-onpage-list" aria-label={name}>
            <Links sections={sections} current={current} onGo={() => setOpen(false)} />
          </nav>
        ) : null}
      </div>
    );
  return (
    <nav className="v2-onpage-rail" aria-label={name}>
      <p className="v2-onpage-title">{name}</p>
      <Links sections={sections} current={current} />
    </nav>
  );
}

/**
 * The index's links. Each title is drawn from `data-title` by CSS and named by `aria-label`, so the page holds each
 * title once as text: a search of the page for a title finds the part itself, not its entry in the index.
 */
function Links({
  sections,
  current,
  onGo,
}: {
  sections: PageSection[];
  current?: string;
  onGo?: () => void;
}) {
  return (
    <ol>
      {sections.map((s) => (
        <li key={s.id}>
          <a
            href={`#${s.id}`}
            aria-label={s.title}
            data-title={s.title}
            aria-current={s.id === current ? 'location' : undefined}
            onClick={(e) => {
              e.preventDefault();
              jumpTo(s.id);
              onGo?.();
            }}
          />
        </li>
      ))}
    </ol>
  );
}
