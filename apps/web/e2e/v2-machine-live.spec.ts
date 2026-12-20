import { expect, test } from './test.js';
import { MACHINES, signIn } from './fixtures.js';

/**
 * The v2 Machine page is live at `/analytics/machines/:id` on the real server, with the engine's real figures and the
 * plant's own machine. The page's own chip opens no drawer (ADR 0085). The machine's id and its code both
 * reach it (a machine's name anywhere carries the code).
 */
const MACHINE = MACHINES[0]!;

test('the Machine page opens at its v1 address on the real server; its own chip opens no drawer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'head');

  await page.goto(`/analytics/machines/${MACHINE.id}`);
  await expect(
    page.getByRole('heading', { level: 1, name: MACHINE.code, exact: true }),
  ).toBeVisible();
  // Key figures in Bhaven's order (review row 43): BD hours, not a breakdown count tile.
  await expect(page.getByRole('region', { name: 'BD hours', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Nameplate', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('[data-state="loading"]')).toHaveCount(0);

  // The same page by the machine's code.
  await page.goto(`/analytics/machines/${MACHINE.code}`);
  await expect(
    page.getByRole('heading', { level: 1, name: MACHINE.code, exact: true }),
  ).toBeVisible();

  // The page's own machine chip names this page: pressing it opens no drawer and goes nowhere else.
  const own = page.getByRole('main').getByRole('link', { name: MACHINE.code, exact: true }).first();
  await expect(own).toHaveAttribute('href', `/analytics/machines/${MACHINE.code}`);
  await own.click();
  await expect(page).toHaveURL(new RegExp(`/analytics/machines/${MACHINE.code}$`));
  await expect(page.locator('aside.v2-drawer')).toHaveAttribute('inert', '');
  await expect(page.getByRole('region', { name: 'Breakdown history', exact: true })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'People who worked on it', exact: true }),
  ).toBeVisible();
});

test('a machine the engine has no page for says so', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'head');
  await page.goto('/analytics/machines/ZZ-0');
  await expect(page.getByText('The engine has no page for this machine yet.')).toBeVisible();
});
