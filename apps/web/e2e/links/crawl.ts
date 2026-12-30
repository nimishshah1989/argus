/**
 * Link check (thread "Check every button and link", 30 Dec 2026): opens every page a login can reach, presses every
 * button, link, tab and row on it, and writes down where each one went.
 *
 * For each control: the page it was on, its label, and what happened: went to a page (with that page's title, its
 * heading, and any failed API reads there), opened a dialog or a full-page detail (with its heading), started a
 * download, changed the page in place, asked the server to change something, or did nothing. A press that opens a
 * dialog, menu or tab has the controls it revealed pressed too (one level down). From every page a press opened, it
 * presses Back (the page's own Back, or the browser's) and writes down where Back landed.
 *
 * Safe by construction: after sign-in, any request a press makes that is not a read (POST, PUT, PATCH, DELETE) is
 * answered inside the browser and never reaches the server; it is written down as "would call <method> <path>".
 * So nothing is saved, sent, deleted or alerted. Sign out is never pressed. Links out of the app (WhatsApp, phone,
 * mail) are listed, not opened.
 *
 *   pnpm exec tsx apps/web/e2e/links/crawl.ts --base http://127.0.0.1:3002 --user admin --password <p> \
 *     --width 1440 --out /tmp/links/admin-1440 [--only /settings] [--start /settings] [--max-pages 400] \
 *     [--minutes 15] [--workers 3] [--known <an earlier run of another login>]
 *
 * Writes `<out>/controls.jsonl` (one line per press), `<out>/pages.json` (pages opened and how each loaded) and
 * `<out>/left.json` (pages found but not opened). `report.ts` turns runs into the list a person reads.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { listControls, pageState, settle } from './page-script.js';
import { pressOne, type Task } from './press-one.js';
import { openTab, type Tab } from './session.js';
import { shapeOf } from './shape.js';
import type { Control, Outcome, PageRow } from './types.js';

function args() {
  const a = process.argv.slice(2);
  const get = (k: string, d: string): string =>
    a.includes(`--${k}`) ? (a[a.indexOf(`--${k}`) + 1] ?? d) : d;
  const all = (k: string) => a.flatMap((v, i) => (v === `--${k}` && a[i + 1] ? [a[i + 1]!] : []));
  return {
    base: get('base', 'http://127.0.0.1:3002'),
    user: get('user', 'admin'),
    password: get('password', process.env.DEMO_PASSWORD ?? ''),
    width: Number(get('width', '1440')),
    out: get('out', '/tmp/links/out'),
    only: all('only'),
    start: all('start'),
    maxPages: Number(get('max-pages', '600')),
    workers: Number(get('workers', '3')),
    known: all('known'),
    again: all('again'),
    pressed: all('pressed'),
    minutes: Number(get('minutes', '0')),
    samples: Number(get('samples', '2')),
    shuffle: get('shuffle', ''),
  };
}

const A = args();
function readJson<T>(file: string, empty: T): T {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : empty;
}
mkdirSync(A.out, { recursive: true });
const CONTROLS = `${A.out}/controls.jsonl`;
/** Identical row buttons and pages of one shape: the first two of a kind are pressed (opened), the rest add nothing. */
const SAMPLES = A.samples;
/** Controls a dialog, menu or tab revealed, pressed one level down, at most this many per opener. */
const REVEALED_MAX = 30;
const SKIP_LABEL = /^(sign out|log out|logout|sign-out|sign out of uptimo)$/i;

/**
 * Links another login already pressed from the same kind of page, landing well: a link goes where its href says
 * whoever presses it, so it is not pressed again (the page it opens is still opened as this login).
 */
function knownLinks(dirs: string[]): Set<string> {
  const known = new Set<string>();
  for (const dir of dirs) {
    const file = `${dir}/controls.jsonl`;
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line) continue;
      const o = JSON.parse(line) as Outcome;
      if (o.result === 'page' && o.control.href && !o.failedReads?.length && o.back?.ok)
        known.add(`${o.pageShape}|${shapeOf(o.control.href)}`);
    }
  }
  return known;
}
const KNOWN = knownLinks(A.known);

/** The pages to open: each new kind of page (by shape) twice at most, inside `--only` when given. */
const queue: string[] = [];
const queued = new Set<string>();
const shapes = new Map<string, number>();
const families = new Map<string, number>();
/** Pages opened per page and drawer kind, whatever their filters. */
const FAMILY_MAX = 4;
const from = new Map<string, string>();
const pages: Record<string, PageRow> = {};
const origin = new URL(A.base).origin;
/** A page's filter and sort settings (by=shift&measure=mttr&view=rank…) are the same page: a few stand for the rest. */
function roomInFamily(u: URL, shape: string): boolean {
  const family = `${familyOf(shape)}|${(u.searchParams.get('drawer') ?? '').split(':')[0]}`;
  const n = families.get(family) ?? 0;
  if (n >= FAMILY_MAX) return false;
  families.set(family, n + 1);
  return true;
}

function enqueue(raw: string, src: string) {
  const u = new URL(raw, A.base);
  if (u.origin !== origin || u.pathname.startsWith('/api') || u.pathname === '/login') return;
  u.hash = '';
  const shape = shapeOf(u.href);
  if (queued.has(u.href) || (shapes.get(shape) ?? 0) >= SAMPLES) return;
  if (!roomInFamily(u, shape)) return;
  if (A.only.length && !A.only.some((o) => u.pathname.startsWith(o))) return;
  shapes.set(shape, (shapes.get(shape) ?? 0) + 1);
  queued.add(u.href);
  from.set(u.href, src);
  queue.push(u.href);
}

const pressedKinds = new Set<string>();
let shellDone = A.again.length > 0;
let total = 0;
const write = (o: Outcome) => {
  total++;
  appendFileSync(CONTROLS, `${JSON.stringify(o)}\n`);
};

/**
 * A page and its tabs and filters are one family (its path and `screen`): a control already pressed on the page is
 * not pressed again on each of its tabs, only what the tab adds.
 */
function familyOf(pageShape: string): string {
  const [path = '', query = ''] = pageShape.split('?');
  const screen = new URLSearchParams(query).get('screen');
  return screen ? `${path}?screen=${screen}` : path;
}

/**
 * Controls this same login already pressed in an earlier, stopped run (--again): not pressed twice, so a long walk
 * can go on where it stopped. The report reads the runs together.
 */
function pressedBefore(dirs: string[], resume: boolean): void {
  const ahead: [string, string][] = [];
  for (const dir of dirs) {
    if (resume) {
      // Pages it opened are not opened again; pages it found and had not opened yet come first.
      for (const url of Object.keys(readJson<Record<string, PageRow>>(`${dir}/pages.json`, {})))
        shapes.set(shapeOf(url), SAMPLES);
      for (const url of readJson<string[]>(`${dir}/left.json`, []))
        ahead.push([url, 'earlier run']);
    }
    for (const o of outcomes(dir)) {
      pressedKinds.add(`${familyOf(o.pageShape)}|${o.via ?? ''}|${o.control.key}`);
      if (resume && o.to) ahead.push([o.to, o.page]);
    }
  }
  for (const [url, src] of ahead) enqueue(url, src);
}

function outcomes(dir: string): Outcome[] {
  const file = `${dir}/controls.jsonl`;
  if (!existsSync(file)) return [];
  const out: Outcome[] = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    try {
      if (line) out.push(JSON.parse(line) as Outcome);
    } catch {
      // a line cut when that run was stopped
    }
  }
  return out;
}

/** Whether to press this control: one of each kind per page family (and per opener), the header and menu once. */
function pick(pageShape: string, c: Control, via: string): boolean {
  if (c.shell && shellDone && !via) return false;
  if (Number(c.key.split('#').pop()) >= SAMPLES) return false;
  const kind = `${familyOf(pageShape)}|${via}|${c.key}`;
  if (pressedKinds.has(kind)) return false;
  pressedKinds.add(kind);
  return true;
}

/** Why a control is written down without a press, or null to press it. */
function notPressed(
  c: Control,
  task: Task,
  pageShape: string,
): Pick<Outcome, 'result' | 'note'> | null {
  if (c.disabled) return { result: 'skipped', note: 'disabled' };
  if (SKIP_LABEL.test(c.label)) return { result: 'skipped', note: 'sign out is never pressed' };
  if (c.external) return { result: 'skipped', note: `link out of the app: ${c.href}` };
  if (
    task.path.length === 1 &&
    c.tag === 'a' &&
    c.href &&
    KNOWN.has(`${pageShape}|${shapeOf(c.href)}`)
  )
    return { result: 'covered', note: 'the same link was pressed as another login' };
  return null;
}

async function openPage(tab: Tab, url: string) {
  tab.log.armed = false;
  await tab.page.evaluate(() => sessionStorage.removeItem('__lc')).catch(() => undefined);
  await tab.page.goto(url, { waitUntil: 'load', timeout: 30000 });
  await settle(tab.page, tab.pending);
  await tab.page.waitForTimeout(250);
}

async function recordPage(tab: Tab, url: string): Promise<{ title: string; controls: Control[] }> {
  tab.log.failed.length = 0;
  tab.log.console.length = 0;
  await openPage(tab, url);
  const st = await pageState(tab.page);
  const controls = await listControls(tab.page);
  pages[url] = {
    shape: shapeOf(url),
    title: st.title,
    heading: st.h,
    failedReads: [...new Set(tab.log.failed)],
    console: [...new Set(tab.log.console)],
    error: st.errorText,
    controls: controls.length,
    from: from.get(url) ?? '',
  };
  if (tab.page.url() !== url) pages[url].redirected = tab.page.url();
  for (const c of controls) if (c.href && !c.external) enqueue(c.href, url);
  return { title: st.title, controls };
}

/** One page being walked: its tab, address, title and the presses still to make (a dialog's controls join them). */
type Walk = { tab: Tab; url: string; title: string; tasks: Task[] };

function baseOf(w: Walk, path: Control[]) {
  const c = path[path.length - 1]!;
  const via =
    path.length > 1
      ? path
          .slice(0, -1)
          .map((p) => p.label)
          .join(' > ')
      : undefined;
  const page = { page: w.url, pageShape: shapeOf(w.url), pageTitle: w.title };
  return { role: A.user, width: A.width, ...page, via, control: c };
}

/**
 * Presses one task and writes what happened. Says whether the page is left as it was, so the next press needs no
 * reload.
 */
async function runTask(w: Walk, task: Task, fresh: boolean): Promise<boolean> {
  const base = baseOf(w, task.path);
  const c = base.control;
  const skip = notPressed(c, task, base.pageShape);
  if (skip) {
    write({ ...base, ...skip, ms: 0 });
    return fresh;
  }
  try {
    if (!fresh || w.tab.page.url() !== w.url) await openPage(w.tab, w.url);
    const { o, revealed } = await pressOne(w.tab, task, base);
    write(o);
    if (o.result === 'page' && o.to) enqueue(o.to, w.url);
    const deeper = revealed.filter((x) => pick(base.pageShape, x, c.key)).slice(0, REVEALED_MAX);
    for (const r of deeper) w.tasks.push({ path: [c, r] });
    return task.path.length === 1 && (o.result === 'nothing' || o.result === 'same-page');
  } catch (e) {
    const note = `press failed: ${(e as Error).message.split('\n')[0]?.slice(0, 160) ?? ''}`;
    write({ ...base, result: 'error', note, ms: 0 });
    return false;
  }
}

async function walkPage(url: string, tab: Tab) {
  const { title, controls } = await recordPage(tab, url);
  const pageShape = shapeOf(url);
  const tasks: Task[] = controls.filter((c) => pick(pageShape, c, '')).map((c) => ({ path: [c] }));
  shellDone = true;
  console.log(
    `[${A.user}@${A.width}] ${pageShape} "${title}": ${controls.length} controls, ${tasks.length} to press, ${queue.length} pages waiting`,
  );
  const w: Walk = { tab, url, title, tasks };
  let fresh = true;
  // `tasks` grows while it is walked: a dialog's controls join it.
  // Past the time limit a page stops mid-way: its unpressed controls are left, never written as checked.
  for (let i = 0; i < tasks.length && !late(); i++) fresh = await runTask(w, tasks[i]!, fresh);
  tab.log.armed = false;
}

const STARTED = Date.now();
/** Past this run's time limit (--minutes). */
function late(): boolean {
  return A.minutes > 0 && Date.now() - STARTED > A.minutes * 60_000;
}

/**
 * The next page in an order fixed by --shuffle (the nightly gives the date): a time-boxed run then reaches different
 * pages on different nights instead of the same first ones every time.
 */
let seed = [...A.shuffle].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
function takeAny(): string | undefined {
  seed = (seed * 1103515245 + 12345) >>> 0;
  return queue.splice(seed % Math.max(1, queue.length), 1)[0];
}

type Progress = { visited: number; active: number };

function pageFailed(url: string, e: unknown): PageRow {
  const error = `page failed: ${(e as Error).message.slice(0, 160)}`;
  return {
    shape: shapeOf(url),
    title: '',
    heading: '',
    failedReads: [],
    console: [],
    error,
    controls: 0,
    from: from.get(url) ?? '',
  };
}

async function worker(tab: Tab, state: Progress) {
  for (;;) {
    const next = A.shuffle ? takeAny() : queue.shift();
    if (!next) {
      if (state.active === 0) return;
      await new Promise((r) => setTimeout(r, 500));
      continue;
    }
    if (state.visited >= A.maxPages || late()) {
      queue.unshift(next);
      return;
    }
    state.visited++;
    state.active++;
    try {
      await walkPage(next, tab);
    } catch (e) {
      pages[next] = pageFailed(next, e);
    }
    state.active--;
    writeFileSync(`${A.out}/pages.json`, JSON.stringify(pages, null, 1));
  }
}

async function main() {
  pressedBefore(A.again, true);
  // Another login's presses (--pressed): the same control on the same page is not pressed again, its pages are.
  pressedBefore(A.pressed, false);
  const executablePath = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
  const browser = await chromium.launch({ executablePath });
  const tabs: Tab[] = [];
  for (let i = 0; i < Math.max(1, A.workers); i++) tabs.push(await openTab(browser, A));
  const first = tabs[0]!;
  console.log(`[${A.user}@${A.width}] signed in, lands on ${first.landing}`);
  writeFileSync(CONTROLS, '');
  enqueue(first.landing, 'sign-in');
  for (const s of A.start) enqueue(s, 'start');
  const state: Progress = { visited: 1, active: 0 };
  // The landing page first, alone, so the header and menu are pressed once.
  await walkPage(queue.shift()!, first);
  await Promise.all(tabs.map((tab) => worker(tab, state)));
  writeFileSync(`${A.out}/pages.json`, JSON.stringify(pages, null, 1));
  // Found but not opened (the page or time limit): the report names them, so a gap is never silent.
  writeFileSync(`${A.out}/left.json`, JSON.stringify(queue, null, 1));
  console.log(
    `[${A.user}@${A.width}] done: ${state.visited} pages, ${total} presses, ${queue.length} not opened`,
  );
  await browser.close();
}

// Stopped early (the nightly time box, or by hand): keep what was found so the report still names the gap.
process.on('SIGTERM', () => {
  writeFileSync(`${A.out}/pages.json`, JSON.stringify(pages, null, 1));
  writeFileSync(`${A.out}/left.json`, JSON.stringify(queue, null, 1));
  process.exit(0);
});

void main();
