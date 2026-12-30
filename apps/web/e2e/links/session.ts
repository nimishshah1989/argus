import type { Browser, BrowserContext, Page, Request } from '@playwright/test';
import { PAGE_SCRIPT } from './page-script.js';

type Storage = { local: Record<string, string>; session: Record<string, string> };

/** What one tab saw since the last reset: the changes it stopped, failed reads, console errors and downloads. */
export type Log = {
  /** While true, any change a request asks for is answered in the browser and written down, never sent. */
  armed: boolean;
  mutations: string[];
  failed: string[];
  console: string[];
  downloads: string[];
};

export type Tab = { page: Page; pending: Set<Request>; log: Log; landing: string };

const PHONE_AGENT =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

function contextOptions(width: number) {
  const screen =
    width < 600
      ? { viewport: { width, height: 844 }, isMobile: true, hasTouch: true, userAgent: PHONE_AGENT }
      : { viewport: { width, height: 900 } };
  return {
    ...screen,
    serviceWorkers: 'block' as const,
    timezoneId: 'Asia/Kolkata',
    acceptDownloads: true,
  };
}

async function signIn(ctx: BrowserContext, who: Who) {
  const page = await ctx.newPage();
  await page.goto(`${who.base}/login`, { waitUntil: 'load' });
  await page.fill('#signin-username', who.user);
  await page.fill('#signin-password', who.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  await page.waitForTimeout(2000);
  const landing = page.url();
  const storage: Storage = await page.evaluate(() => ({
    local: { ...localStorage },
    session: { ...sessionStorage },
  }));
  await page.close();
  return { landing, storage };
}

/** Every new page of the tab starts from the storage of sign-in: what a previous press left is put back. */
function restoreStorage(s: Storage) {
  if (sessionStorage.getItem('__lc') === '1') return;
  for (const k of Object.keys(localStorage)) if (!(k in s.local)) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(s.local))
    if (localStorage.getItem(k) !== v) localStorage.setItem(k, v);
  for (const [k, v] of Object.entries(s.session)) sessionStorage.setItem(k, v);
  sessionStorage.setItem('__lc', '1');
}

function watch(page: Page, pending: Set<Request>, log: Log) {
  page.on('request', (r) => {
    if (r.url().includes('/api/')) pending.add(r);
  });
  page.on('requestfinished', (r) => {
    pending.delete(r);
    if (!r.url().includes('/api/')) return;
    void r.response().then((res) => {
      if (res && res.status() >= 400)
        log.failed.push(`${res.status()} ${r.method()} ${new URL(r.url()).pathname}`);
    });
  });
  page.on('requestfailed', (r) => {
    pending.delete(r);
    if (r.url().includes('/api/') && !/aborted/i.test(r.failure()?.errorText ?? ''))
      log.failed.push(`failed ${r.method()} ${new URL(r.url()).pathname}`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text()))
      log.console.push(m.text().slice(0, 160));
  });
  page.on('pageerror', (e) => log.console.push(`pageerror: ${e.message.slice(0, 160)}`));
  page.on('download', (d) => log.downloads.push(d.suggestedFilename()));
  page.on('dialog', (d) => {
    log.mutations.push(`browser ${d.type()}: ${d.message().slice(0, 80)}`);
    void d.dismiss().catch(() => undefined);
  });
}

/**
 * A signed-in tab in a browser context of its own (tabs of one context share storage, and one putting the sign-in
 * storage back would sign the others out for a moment), with every change request stopped while `log.armed`.
 */
export type Who = { base: string; user: string; password: string; width: number };

export async function openTab(browser: Browser, who: Who): Promise<Tab> {
  const ctx = await browser.newContext(contextOptions(who.width));
  await ctx.addInitScript(PAGE_SCRIPT);
  const { landing, storage } = await signIn(ctx, who);
  const page = await ctx.newPage();
  const pending = new Set<Request>();
  const log: Log = { armed: false, mutations: [], failed: [], console: [], downloads: [] };
  await page.addInitScript(restoreStorage, storage);
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    if (req.method() !== 'GET' && req.method() !== 'HEAD' && log.armed) {
      log.mutations.push(`${req.method()} ${new URL(req.url()).pathname}`);
      // Answered here, never sent: nothing is saved, sent or alerted.
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      return;
    }
    await route.continue();
  });
  watch(page, pending, log);
  return { page, pending, log, landing };
}

export function resetLog(log: Log) {
  log.mutations.length = 0;
  log.failed.length = 0;
  log.console.length = 0;
  log.downloads.length = 0;
}
