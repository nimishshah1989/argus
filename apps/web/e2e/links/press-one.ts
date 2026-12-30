import type { Page } from '@playwright/test';
import { listControls, pageState, press, settle } from './page-script.js';
import { resetLog, type Tab } from './session.js';
import { shapeOf } from './shape.js';
import type { Control, Outcome, State } from './types.js';

/** What a press is checked from: the page it is on, and the openers to press first (a menu, a dialog, a tab). */
export type Task = { path: Control[] };
type Base = Omit<Outcome, 'result' | 'ms'>;

const BACK =
  '.v2-back-link, .v2-drawer-close .v2-btn-ghost, main .v2-back button, main .v2-back a, .v2-drawer .v2-back button, main a:has-text("←"), main button:has-text("←")';

/** Presses the openers; false when one is not there. */
async function pressOpeners(tab: Tab, openers: Control[]): Promise<boolean> {
  for (const step of openers) {
    if (!(await press(tab.page, step.key))) return false;
    await tab.page.waitForTimeout(250);
    await settle(tab.page, tab.pending, 5000);
  }
  return true;
}

type Change = { before: State; after: State; beforeUrl: string; afterUrl: string };

/** What kind of thing happened: another page, a dialog, a change asked for, a change in place, or nothing. */
function kindOf(o: Outcome, ch: Change, c: Control): void {
  const { before, after, beforeUrl, afterUrl } = ch;
  if (afterUrl !== beforeUrl) {
    const to = {
      to: afterUrl,
      toShape: shapeOf(afterUrl),
      toTitle: after.title,
      toHeading: after.h,
    };
    Object.assign(o, { result: 'page', ...to });
    if (after.dialog) o.dialog = after.dialog;
    if (after.errorText) o.toError = after.errorText;
  } else if (after.dialog && after.dialog !== before.dialog) {
    Object.assign(o, { result: 'dialog', dialog: after.dialog.slice(0, 120) });
  } else if (o.mutations?.length) {
    o.result = 'would-change';
  } else if (after.fingerprint !== before.fingerprint || after.title !== before.title) {
    o.result = 'in-place';
  } else if (c.href && new URL(c.href, beforeUrl).href === beforeUrl) {
    o.result = 'same-page';
  }
}

/** The result, from what changed; an error shown, a failed read or a sign-out wins over a quiet result. */
function resultOf(o: Outcome, ch: Change, c: Control): void {
  if (o.result !== 'popup' && o.result !== 'download') kindOf(o, ch, c);
  if (ch.after.errorText && ch.after.errorText !== ch.before.errorText)
    o.pageErrorText = ch.after.errorText;
  const quiet = o.result === 'nothing' || o.result === 'in-place';
  if (quiet && (o.failedReads?.length || o.pageErrorText)) o.result = 'error';
  if (new URL(ch.afterUrl).pathname === '/login')
    Object.assign(o, { result: 'error', note: 'the press signed the login out' });
}

/** The outcome as the tab's log saw it: a new tab, a download, or nothing yet. */
async function firstLook(tab: Tab, base: Base, popup: Page | null): Promise<Outcome> {
  const { log } = tab;
  const o: Outcome = {
    ...base,
    result: popup ? 'popup' : log.downloads.length ? 'download' : 'nothing',
    mutations: [...new Set(log.mutations)],
    failedReads: [...new Set(log.failed)],
    consoleErrors: [...new Set(log.console)],
    ms: 0,
  };
  if (popup) o.to = popup.url();
  if (log.downloads.length) o.download = log.downloads.join(', ');
  await popup?.close().catch(() => undefined);
  return o;
}

/** From a page a press opened: the page's own Back when it has one, else the browser's; where it landed. */
async function checkBack(tab: Tab, beforeUrl: string): Promise<Outcome['back']> {
  const page: Page = tab.page;
  const backEl = await page.$(BACK);
  if (backEl) {
    const label = (await backEl.innerText().catch(() => '')).trim().replace(/\s+/g, ' ');
    await backEl.click({ timeout: 3000 }).catch(() => undefined);
    await page.waitForTimeout(300);
    await settle(page, tab.pending, 6000);
    return { how: 'in-app', label, landed: page.url(), ok: page.url() === beforeUrl };
  }
  await page.goBack({ timeout: 8000 }).catch(() => undefined);
  await page.waitForTimeout(300);
  return { how: 'browser', landed: page.url(), ok: page.url() === beforeUrl };
}

/**
 * Presses one control (after its openers) on a page that is already open, and says what happened. Returns the
 * outcome and the controls the press revealed (for a dialog, menu or tab), to be pressed one level down.
 */
export async function pressOne(
  tab: Tab,
  task: Task,
  base: Base,
): Promise<{ o: Outcome; revealed: Control[] }> {
  const t1 = Date.now();
  const c = task.path[task.path.length - 1]!;
  tab.log.armed = true;
  const reached = await pressOpeners(tab, task.path.slice(0, -1));
  const before = await pageState(tab.page);
  const beforeUrl = tab.page.url();
  const beforeKeys = new Set((await listControls(tab.page)).map((x) => x.key));
  resetLog(tab.log);
  // A mark on the page: gone after the press means the whole app loaded again (a plain link, not the router).
  await tab.page
    .evaluate(() => ((globalThis as { __lcMark?: number }).__lcMark = 1))
    .catch(() => {});
  const popupP = tab.page
    .context()
    .waitForEvent('page', { timeout: 1200 })
    .catch(() => null);
  if (!reached || !(await press(tab.page, c.key))) {
    const note = reached ? 'not on the page after a reload' : 'its opener was not found';
    return { o: { ...base, result: 'not-found', note, ms: Date.now() - t1 }, revealed: [] };
  }
  await tab.page.waitForTimeout(300);
  await settle(tab.page, tab.pending, 8000);
  const o = await firstLook(tab, base, await popupP);
  const after = await pageState(tab.page);
  resultOf(o, { before, after, beforeUrl, afterUrl: tab.page.url() }, c);
  const kept = await tab.page
    .evaluate(() => (globalThis as { __lcMark?: number }).__lcMark === 1)
    .catch(() => true);
  if (!kept && o.result === 'page' && !o.note) o.note = 'reloaded the whole app';
  const opens = task.path.length === 1 && (o.result === 'dialog' || o.result === 'in-place');
  const revealed = opens
    ? (await listControls(tab.page)).filter((x) => !beforeKeys.has(x.key) && !x.shell)
    : [];
  if (o.result === 'page') o.back = await checkBack(tab, beforeUrl);
  o.ms = Date.now() - t1;
  return { o, revealed };
}
