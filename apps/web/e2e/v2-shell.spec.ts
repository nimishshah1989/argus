import type { Page } from '@playwright/test';
import { expect, test } from './test.js';
import { signIn } from './fixtures.js';
import { openProfile } from './profile.js';

/**
 * Ticket 91, the v2 shell: what v1's analytics shell had (the Desk link, the Ctrl K search over every page) and a rail
 * that moves through the router. They run on the Machines register, a v2 screen at its v1 address; the shell is the
 * frame, so what the register shows does not matter and nothing is stubbed.
 */
/**
 * The menu of floor words (ADR 0086) in the top menu's order (ADR 0230): a wide screen's bar shows seven names and the
 * desk, with Spares under Machines and Park for later under Reports; the phone menu lists each right after its parent.
 */
const BAR = ['Today', 'Breakdowns', 'Machines', 'PM', 'Team', 'Reports', 'Chat', 'Desk'];
const rail = (page: Page) => page.getByRole('navigation', { name: 'Analytics', exact: true });
const searchButton = (page: Page) => page.getByRole('button', { name: /^Search/ });

async function openMachines(page: Page, username: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, username);
  await page.goto('/analytics/machines');
  await expect(searchButton(page)).toBeVisible();
  // The figures arrive and the screen swaps its loading frame for its own: wait for that before opening anything.
  await page.waitForLoadState('networkidle');
}

test('the Desk link ends the rail for a head, and a click on it opens the desk', async ({
  page,
}) => {
  await openMachines(page, 'head');
  await expect(rail(page).getByRole('link')).toHaveText(BAR);
  await rail(page).getByRole('link', { name: 'Machines', exact: true }).hover();
  await expect(rail(page).getByRole('link', { name: 'Spares', exact: true })).toBeVisible();
  await expect(rail(page).getByRole('link', { name: 'Machines', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await rail(page).getByRole('link', { name: 'Desk', exact: true }).click();
  await expect(page).toHaveURL(/\/desk(\/|$|\?)/);
});

/** The Guide, in the profile menu at the header's right (Bhaven's review row 21). */
const guide = async (page: Page) =>
  (await openProfile(page)).getByRole('link', { name: 'Guide', exact: true });

test('a technician has the way out to the desk on the rail, the Guide in the header, and no figures sections', async ({
  page,
}) => {
  await openMachines(page, 'asha');
  await expect(rail(page).getByRole('link')).toHaveText(['Chat', 'Desk']);
  await expect(await guide(page)).toHaveAttribute('href', '/analytics/guide');
});

test('an operator has the Guide in the header and no desk: the rail holds the floor and the live board', async ({
  page,
}) => {
  await openMachines(page, 'op');
  await expect(rail(page).getByRole('link')).toHaveText(['Floor', 'Chat', 'Live board']);
  await expect(await guide(page)).toHaveAttribute('href', '/analytics/guide');
});

test('Ctrl K opens a search over every page, typing narrows it, Enter goes there and Esc puts focus back', async ({
  page,
}) => {
  await openMachines(page, 'head');
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', {
    name: 'Search machines, tickets, people and pages',
    exact: true,
  });
  await expect(palette).toBeVisible();
  await expect(
    page.getByRole('combobox', { name: 'Type a machine, ticket number, name or page' }),
  ).toBeFocused();
  await page.keyboard.type('mttr');
  await expect(palette.getByRole('option')).toHaveCount(1);
  await expect(palette.getByRole('option')).toContainText('Screen in Breakdowns');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/analytics\/breakdowns\?screen=a3-mttr-mtbf$/);
  await expect(page.getByRole('heading', { level: 1, name: 'MTTR and MTBF' })).toBeVisible();
  await expect(rail(page).getByRole('link', { name: 'Breakdowns', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );

  await page.goto('/analytics/machines');
  await expect(searchButton(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  await searchButton(page).click();
  await expect(palette).toBeVisible();
  await page.keyboard.type('zzzz');
  await expect(palette.getByText('Nothing matches')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(palette).toHaveCount(0);
  await expect(searchButton(page)).toBeFocused();
});

test('a click on the section you are already on adds no history entry', async ({ page }) => {
  await openMachines(page, 'head');
  await rail(page).getByRole('link', { name: 'Machines', exact: true }).click();
  await expect(page).toHaveURL(/\/analytics\/machines$/);
  await page.goBack();
  await expect(page).not.toHaveURL(/\/analytics\/machines$/);
});

test('a rail click goes to the page without loading a new document', async ({ page }) => {
  await openMachines(page, 'head');
  await page.evaluate(() => {
    (window as unknown as { stayed: boolean }).stayed = true;
  });
  await rail(page).getByRole('link', { name: 'Reports', exact: true }).click();
  await expect(page).toHaveURL(/\/analytics\/reports$/);
  // Reports opens on the monthly report, a v2 page since ticket 763.
  await expect(page.getByRole('heading', { level: 1, name: 'Monthly report' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
});
