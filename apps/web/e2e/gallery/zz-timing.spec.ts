import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { openShowDetail } from '../show-detail.js';
import { mockPlant } from './plant-mock.js';

/**
 * BD % and PM split, Category and cell and MTTR and MTBF, live at their v1 address in the real app (the router, the
 * shell, the live reader and the rows panel), with the engine's frozen answer for the 11 November plant as the figures
 * reply and an invented ticket list behind the rows. No database: the API is answered in the browser. The real-server
 * run of the same screens is `e2e/analytics-breakdowns.spec.ts`.
 */
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const B = '/analytics/breakdowns?screen=';
const SCREEN_A1 = 'a1-bd-pm';
const SCREEN_A2 = 'a2-category-cell';
const SCREEN_A3 = 'a3-mttr-mtbf';
const SCREEN_A9 = 'a9-bottleneck-forecast';

type KeyTable = { title: string; header: string[]; rows: string[][] };
type KeyPage = {
  title: string;
  kpis: { label: string; value: string; sub: string }[];
  tables: KeyTable[];
  charts: { id: string }[];
};
const keyOf = (name: string): { pages: KeyPage[] } =>
  JSON.parse(
    readFileSync(new URL(`../../../../fixtures/answer-key/${name}.json`, import.meta.url), 'utf8'),
  ) as { pages: KeyPage[] };
const A1 = keyOf(SCREEN_A1).pages[0]!;
const A2 = keyOf(SCREEN_A2).pages[0]!;
const A3 = keyOf(SCREEN_A3).pages[0]!;

/** Ids in the server's shape (the drill reply is checked against its schema), ending in the number the ticket's ref shows. */
const ticketIds = (count: number) =>
  Array.from(
    { length: count },
    (_, at) => `00000000-0000-4000-8000-${String(at + 1).padStart(12, '0')}`,
  );
const FIRST_REF = 'BD-0001';
const drawer = (page: Page) => page.locator('aside.v2-drawer');
const tabs = (page: Page) =>
  page.getByRole('group', { name: 'Screens in Why machines stop', exact: true });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** The figures reply: the three frozen pages, each counting these tickets; the drill answers a row for every id it is asked. */
async function stub(page: Page, ids: string[] = ticketIds(2)): Promise<string[][]> {
  const asked: string[][] = [];
  const figure = (key: string, value: unknown) => ({
    key,
    screen: key,
    owner: 40,
    status: 'ready',
    value,
    drill: { type: 'ticket', ids },
  });
  await mockPlant(page);
  await page.route('**/api/v1/analytics/figures**', (route: Route) =>
    route.fulfill({
      json: {
        asOf: '2026-11-11',
        profile: {},
        excludedMachines: 0,
        rows: { machines: 125, moves: 0, tickets: ids.length, tasks: 0, reports: 0, people: 0 },
        figures: [
          figure(SCREEN_A1, keyOf(SCREEN_A1)),
          figure(SCREEN_A2, keyOf(SCREEN_A2)),
          figure(SCREEN_A3, keyOf(SCREEN_A3)),
          { ...figure(SCREEN_A9, keyOf(SCREEN_A9)), drill: { type: 'machine', ids: [] } },
        ],
      },
    }),
  );
  await page.route('**/api/v1/analytics/drill**', (route: Route) => {
    const wanted = (new URL(route.request().url()).searchParams.get('ids') ?? '').split(',');
    asked.push(wanted);
    return route.fulfill({
      json: {
        type: 'ticket',
        rows: wanted.map((id) => ({
          id,
          ref: `BD-${id.slice(-4)}`,
          kind: 'stopped',
          status: 'closed',
          machineId: null,
          reportedAt: '2026-11-07T08:00:00.000Z',
          closedAt: '2026-11-07T09:30:00.000Z',
          source: 'history',
          downtimeMin: 90,
          repairMin: 60,
          workType: null,
        })),
      },
    });
  });
  return asked;
}

async function open(page: Page, screen: string, theme: 'light' | 'dark' = 'light') {
  await page.emulateMedia({ colorScheme: theme });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${B}${screen}`);
  await page.mouse.move(900, 700);
}

/**
 * The four pages fold into the Breakdown explorer (ADR 0072 decision 4): each old address draws the explorer under its
 * old title, and the old page sits whole in "All the numbers" as its own part. Opens every fold, then gives the part.
 */
async function partOf(page: Page, title: string) {
  // The heading draws before the figures reply; the fold is there once the explorer has its model.
  await openShowDetail(
    page,
    page.locator('details.v2-show-detail > summary', { hasText: 'All the numbers' }),
  );
  return region(page, title);
}

const noSidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);


for (const [screen, title] of [[SCREEN_A1,'BD % and PM split'],[SCREEN_A2,'Category and cell'],[SCREEN_A3,'MTTR and MTBF']] as const)
test(`time ${screen}`, async ({ page }) => {
  await stub(page);
  await open(page, screen);
  const part = await partOf(page, title);
  await page.waitForTimeout(1500);
  if (process.env.NORESIZE) await page.evaluate(() => { const d = window.dispatchEvent.bind(window); (window as any).dispatchEvent = (e: Event) => e.type === 'resize' ? true : d(e); });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
  await page.evaluate(() => { (window as any).__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as any).__lt.push(Math.round(e.duration)); }).observe({ type: 'longtask' }); });
  const cdp0 = await page.context().newCDPSession(page);
  await cdp0.send('Profiler.enable'); await cdp0.send('Profiler.setSamplingInterval', { interval: 100 }); await cdp0.send('Profiler.start');
  const btn = await part.getByRole('button', { name: 'See the rows', exact: true }).elementHandle();
  const inpage = await page.evaluate((b) => new Promise<number[]>((done) => {
    const t = performance.now(); let shell = -1;
    (b as HTMLElement).click();
    const tick = () => {
      const d = document.querySelector('aside.v2-drawer');
      if (shell < 0 && d && d.children.length) shell = performance.now() - t;
      const hit = [...(d?.querySelectorAll('a') ?? [])].some((a) => a.textContent?.trim() === 'BD-0001');
      if (hit) requestAnimationFrame(() => done([Math.round(shell), Math.round(performance.now() - t)])); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), btn);
  console.log('INPAGE drawer-shell/rows-painted ms', JSON.stringify(inpage));
  { const { profile } = await cdp0.send('Profiler.stop');
    const byId = new Map(profile.nodes.map((n: any) => [n.id, n])); const parent = new Map<number, number>();
    for (const n of profile.nodes as any[]) for (const c of n.children ?? []) parent.set(c, n.id);
    const self = new Map<string, number>(); const total = new Map<string, number>();
    const name = (n: any) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`;
    profile.samples!.forEach((id: number, i: number) => { const ms = profile.timeDeltas![i]! / 1000; const n: any = byId.get(id); self.set(name(n), (self.get(name(n)) ?? 0) + ms);
      const seen = new Set<string>(); let cur: number | undefined = id; while (cur !== undefined) { const k = name(byId.get(cur)); if (!seen.has(k)) { seen.add(k); total.set(k, (total.get(k) ?? 0) + ms); } cur = parent.get(cur); } });
    console.log('SELF\n' + [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, v]) => `${Math.round(v)}ms ${k}`).join('\n'));
    console.log('TOTAL\n' + [...total.entries()].sort((a, b) => b[1] - a[1]).slice(0, 45).map(([k, v]) => `${Math.round(v)}ms ${k}`).join('\n')); }
  const t0 = Date.now();
  await expect(drawer(page).getByRole('link', { name: FIRST_REF, exact: true })).toBeVisible({ timeout: 30_000 });
  const t1 = Date.now();
  await page.waitForTimeout(3000);
  const long = await page.evaluate(() => (window as any).__lt);
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map<string, number>(); const byId = new Map(profile.nodes.map((n: any) => [n.id, n]));
  const dt = profile.timeDeltas!; profile.samples!.forEach((id: number, i: number) => { const n: any = byId.get(id); const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`; self.set(k, (self.get(k) ?? 0) + dt[i]! / 1000); });
  console.log('TOP', [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${Math.round(v)}ms ${k}`).join('\n'));
  console.log('LONG', JSON.stringify(long));
  console.log(`TIMING ${screen} ${process.env.BASE} rows-visible ${t1 - t0} ms`);
});
