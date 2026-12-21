import { expect, test } from '@playwright/test';
import { machineLinkGoesToPage } from './machine-link.js';

/**
 * The rail opens to 212 px over the page while the pointer is on it, and a machine chip in the first column of a table
 * sits under that open rail. A pointer left on the rail (a new page's pointer starts at the corner) must not strand the
 * chip: moving the pointer onto the page closes the rail and the chip goes to its machine's page (ADR 0085). From 1024 px
 * the menu is the top row and never opens over the page (ADR 0230), so this runs where the rail still opens on hover.
 */
test('a machine chip under the open rail goes to its page once the pointer leaves the rail', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto('/gallery?view=v2-action-center&theme=light');
  await expect(page.getByRole('heading', { level: 1, name: 'Action Center' })).toBeVisible();
  const risk = page.getByRole('region', { name: 'Machines needing attention' });
  const chip = risk.getByRole('link', { name: 'HMC-2', exact: true }).first();
  await chip.scrollIntoViewIfNeeded();
  const rail = page.locator('.v2-rail');
  await page.mouse.move(10, 10);
  await expect
    .poll(() => rail.evaluate((e) => e.getBoundingClientRect().width))
    .toBeGreaterThan(200);
  await page.mouse.move(720, 450);
  await expect.poll(() => rail.evaluate((e) => e.getBoundingClientRect().width)).toBeLessThan(100);
  await machineLinkGoesToPage(page, chip, 'HMC-2');
});
