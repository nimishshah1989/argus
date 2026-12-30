import { expect, test } from './test.js';
import { signIn } from './fixtures.js';

/**
 * Bhaven's review row 51 (ADR 0217): the Breakdown log is a controlled document. Its number and title stand at the
 * top as the Machines register's do; the admin can edit them, a technician cannot. No number until the company types
 * one: another company's is never shown.
 */
test('the Breakdown log shows its document number and title', async ({ page }) => {
  await signIn(page, 'admin');
  await page.goto('/analytics/breakdowns');
  const bar = page.locator('.v2-doc-head');
  await expect(bar.getByText('Breakdown History', { exact: true })).toBeVisible();
  // A company prints only the number it has typed (migration 0162): this one has typed none.
  await expect(bar.getByText('Document no.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit document details' })).toBeVisible();
});

test('a technician reads the document head but cannot edit it', async ({ page }) => {
  await signIn(page, 'asha');
  await page.goto('/analytics/breakdowns');
  await expect(
    page.locator('.v2-doc-head').getByText('Breakdown History', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit document details' })).toHaveCount(0);
});
