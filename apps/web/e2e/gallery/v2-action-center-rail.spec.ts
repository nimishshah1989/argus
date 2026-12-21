import { expect, test } from '@playwright/test';
import { machineLinkGoesToPage } from './machine-link.js';

/**
 * The sidebar never opens over the page (ADR 0234, Nimish 21 Dec; it used to open to 212 px over the page under the
 * pointer). Folded to icons, a pointer resting on it leaves it 60 px wide, so a machine chip in the first column of a
 * table is never under it and goes to its machine's page (ADR 0085).
 */
test('a machine chip beside the folded sidebar goes to its page; the sidebar never opens over it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto('/gallery?view=v2-action-center&theme=light');
  await expect(page.getByRole('heading', { level: 1, name: 'Action Center' })).toBeVisible();
  const risk = page.getByRole('region', { name: 'Machines needing attention' });
  const chip = risk.getByRole('link', { name: 'HMC-2', exact: true }).first();
  await chip.scrollIntoViewIfNeeded();
  const rail = page.locator('.v2-rail');
  await page.getByRole('button', { name: 'Fold the menu', exact: true }).click();
  await page.mouse.move(10, 10);
  await expect.poll(() => rail.evaluate((e) => e.getBoundingClientRect().width)).toBeLessThan(100);
  await machineLinkGoesToPage(page, chip, 'HMC-2');
});
