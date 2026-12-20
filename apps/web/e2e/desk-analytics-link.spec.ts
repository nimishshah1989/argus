import { expect, test } from './test.js';
import { signIn } from './fixtures.js';

/**
 * Owner ruling (19 Nov): the desk menu links to Analytics for exactly the roles the analytics shell opens for
 * (`canAnalytics`): supervisor, head, plant head and admin. Operators, technicians and the board login do not get it.
 * Bhaven's review row 73 (ADR 0201): the Desk page itself is the phone app, nothing more, so the way to the figures is
 * the main menu's Today entry, which the rail carries on the desk for exactly those roles.
 */
const WITH_LINK = ['sup', 'head', 'ph', 'admin'] as const;
const WITHOUT_LINK = ['asha', 'op', 'brd'] as const;

for (const login of WITH_LINK)
  test(`${login} sees the Today entry on the desk's menu and it opens Today`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, login);
    await page.goto('/desk');
    const entry = page.getByRole('link', { name: 'Today', exact: true });
    await expect(entry).toBeVisible();
    await entry.click();
    await expect(page).toHaveURL(/\/analytics\/today$/);
  });

for (const login of WITHOUT_LINK)
  test(`${login} has no Today entry on the desk's menu`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, login);
    await page.goto('/desk');
    await expect(page.getByRole('link', { name: 'Today', exact: true })).toHaveCount(0);
  });
