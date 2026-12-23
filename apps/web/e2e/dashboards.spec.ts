import { expect, test } from './test.js';
import { TENANT_WEB_URL, signIn } from './fixtures.js';
import { openProfile } from './profile.js';

/**
 * My dashboard (ADR 0120, ADR 0122) on the real stack: a head opens the role's own cards, makes a copy, adds a card
 * from the catalogue, moves one with the keyboard, saves, and finds the same dashboard after a reload. Then shares it,
 * and a supervisor reads it without the card a supervisor may not see.
 */
test('a head builds a dashboard, it survives a reload, and a shared copy hides a forbidden card', async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'cards are moved on a wide screen');
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'head');
  await page.goto('/analytics/today/dashboards');

  const cards = page.locator('.v2-dash-card');
  await expect(cards.first()).toBeVisible();
  const standard = await cards.count();
  expect(standard).toBeGreaterThan(3);
  // Bhaven's review row 3 took My dashboard out of Today's tab row; since Park for later left the menu it opens from
  // the profile menu (ADR 0320).
  const profile = await openProfile(page);
  await expect(profile.getByRole('link', { name: 'My dashboard', exact: true })).toHaveAttribute(
    'href',
    '/analytics/today/dashboards',
  );
  await page.keyboard.press('Escape');
  await expect(profile).toBeHidden();
  // The role's dashboard is not the person's to change: a copy is.
  await page.getByRole('button', { name: 'Make a copy', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).fill('Cell watch');
  await page.getByRole('button', { name: 'Add a card', exact: true }).click();
  await page.getByLabel(/^Search \d+ cards$/).fill('Money lost');
  await page.getByRole('button', { name: 'Add as Number', exact: true }).first().click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(cards).toHaveCount(standard + 1);

  // The keyboard moves a card: the first one goes one column right and still overlaps nothing.
  const first = page.locator('.v2-dash-cell').first();
  const before = await first.evaluate((el) => (el as HTMLElement).style.gridColumn);
  await first.getByRole('button', { name: /^Move / }).press('ArrowRight');
  await expect
    .poll(() => first.evaluate((el) => (el as HTMLElement).style.gridColumn))
    .not.toBe(before);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Change cards', exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('combobox', { name: 'Dashboard', exact: true }).locator('option:checked'),
  ).toContainText('Cell watch');
  await expect(cards).toHaveCount(standard + 1);
  await expect(page.locator('.v2-dash-card', { hasText: 'Money' }).first()).toBeVisible();

  // Share it with supervisors.
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await page.getByLabel('supervisors', { exact: true }).click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('supervisors', { exact: true })).toBeChecked();

  const other = await browser.newContext({ baseURL: TENANT_WEB_URL });
  const theirs = await other.newPage();
  await theirs.setViewportSize({ width: 1440, height: 900 });
  await signIn(theirs, 'sup');
  await theirs.goto('/analytics/today/dashboards');
  const picker = theirs.getByRole('combobox', { name: 'Dashboard', exact: true });
  const shared = await picker
    .locator('option', { hasText: 'Cell watch, shared by' })
    .getAttribute('value');
  await picker.selectOption(shared!);
  await expect(theirs.locator('.v2-dash-card')).toHaveCount(standard);
  await expect(
    theirs.getByText('1 card is left out because your role may not see it.'),
  ).toBeVisible();
  await expect(theirs.getByRole('button', { name: 'Change cards', exact: true })).toHaveCount(0);
  await other.close();
});
