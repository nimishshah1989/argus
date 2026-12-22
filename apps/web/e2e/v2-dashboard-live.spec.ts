import type { Page } from '@playwright/test';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { expect, test } from './test.js';
import { MACHINES, apiFetch, apiLogin, signIn } from './fixtures.js';
import { openShowDetail } from './show-detail.js';
import { unpackIds } from '@uptimo/shared/figures-parts';
import { LIGHT_READ } from './figures-route.js';

/**
 * The v2 Dashboard is live at `/analytics/today` on the real server, with the engine's real figures. The one stub is
 * the desk's `/state`: the seed has no breached clock, so one ticket on a real machine is added to its reply to give the
 * strip, and the machine chip, something to open.
 */
const MACHINE = MACHINES[0]!;

async function stubStrip(page: Page): Promise<void> {
  const token = await apiLogin('head');
  await page.route('**/api/v1/state', async (route) => {
    const reply = await apiFetch('/api/v1/state', {
      headers: { authorization: `Bearer ${token}` },
    });
    const state = (await reply.json()) as { open: unknown[] };
    state.open.push({
      id: '10000000-0000-4000-8000-0000000000d1',
      ref: 'BD-2611-11-1',
      kind: 'stopped',
      status: 'open',
      machineId: MACHINE.id,
      problem: 'Spindle alarm',
      reportedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
      machineRunningAt: null,
      machineStoppedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
      waitSince: null,
      handedOver: false,
      parentId: null,
      taskExpectedOn: null,
      location: null,
      sla: { ack: { breached: true }, restore: { breached: false } },
    });
    await route.fulfill({ json: state });
  });
}

test('the Dashboard opens at its v1 address with the engine’s figures; a machine name opens its page and Back returns', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await stubStrip(page);
  const response = page.waitForResponse(
    (reply) => LIGHT_READ(reply.url()) && reply.status() === 200,
  );
  await signIn(page, 'head');
  await expect(page).toHaveURL(/\/analytics\/today$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Today', exact: true })).toBeVisible();
  const reply = unpackIds((await (await response).json()) as FiguresReply);

  // The engine sends every number figure; Today cards the headline ones; the strip is built from the desk's own state.
  const numbers = reply.figures.filter(
    (figure) => figure.screen === 'dashboard' && typeof figure.value === 'number',
  );
  expect(numbers.length).toBeGreaterThan(5);
  // Any closed fold first (ADR 0041); Today keeps only the headline figures, the rest moved (ADR 0078).
  await openShowDetail(page);
  await expect(page.getByRole('region', { name: 'Fleet availability', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Total machines', exact: true })).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);

  // Bhaven's review row 14: the stopped machine is named in the one line under the search; its code opens the plant's
  // own machine page, and Back returns to the dashboard.
  const strip = page.locator('.today-down');
  await expect(strip).toContainText('down now');
  await strip.getByRole('link', { name: MACHINE.code, exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/analytics/machines/${MACHINE.code}$`));
  await expect(
    page.getByRole('heading', { level: 1, name: MACHINE.code, exact: true }),
  ).toBeVisible();
  await expect(page.locator('aside.v2-drawer')).toHaveAttribute('inert', '');
  await page.goBack();
  await expect(page).toHaveURL(/\/analytics\/today/);
});
