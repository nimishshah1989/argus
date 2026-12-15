import { expect, test } from './test.js';
import { signIn } from './fixtures.js';

/**
 * Ticket 86a: the approved navigation map on the real analytics screens. The shell is a frame: the screens
 * inside keep their own journeys (the other analytics specs), so this one checks the frame alone. It stands on the
 * annual report, the last page to leave the v1 frame (ticket 765): the v1 header's disabled Period picker went with it,
 * and each report now prints its own period line (analytics-reports.spec.ts).
 */
/** The menu of five questions (ADR 0072 decision 5); the Guide is the header's "?", not a rail entry. */
const SECTIONS = [
  'What needs me now',
  'Why machines stop',
  'Which machines hurt',
  'Is the team coping',
  'How the month went',
];

test('a head sees the five questions, the Guide in the header, and tabs inside a section', async ({
  page,
}, testInfo) => {
  const wide = testInfo.project.name === 'chromium';
  if (wide) await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'head');
  await page.goto('/analytics/reports?screen=annual-report');
  if (!wide) await page.getByRole('button', { name: 'Menu', exact: true }).click();

  const menu = page.getByRole('navigation', { name: 'Analytics', exact: true });
  await expect(menu.getByRole('link')).toHaveText([...SECTIONS, 'Desk']);
  await expect(menu.getByRole('link', { name: 'How the month went', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  if (!wide) await page.keyboard.press('Escape');
  await expect(
    page.locator('header.v2-header').getByRole('link', { name: 'Guide', exact: true }),
  ).toHaveAttribute('href', '/analytics/guide');
  if (!wide) await page.getByRole('button', { name: 'Menu', exact: true }).click();

  // How the month went marks its own tab on the annual report: one row, the question's own tabs (ADR 0078).
  const reports = page.getByRole('group', { name: 'Screens in How the month went', exact: true });
  await expect(reports.getByRole('button')).toHaveText(['Monthly', 'Annual', 'Money', 'Forecast']);
  await expect(reports.getByRole('button', { name: 'Annual', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // A section's screens are tabs: Is the team coping opens Manpower, its first page, beside Planned work and the Manpower planner (ADR 0078).
  await menu.getByRole('link', { name: 'Is the team coping', exact: true }).click();
  await expect(page).toHaveURL(/\/analytics\/breakdowns\?screen=a4-manpower$/);
  const tabs = page.getByRole('group', { name: 'Screens in Is the team coping', exact: true });
  await expect(tabs.getByRole('button')).toHaveText([
    'Manpower',
    'Planned work',
    'Manpower planner',
  ]);
  await expect(tabs.getByRole('button', { name: 'Manpower', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Money Matters sits under the month now (ADR 0078 decision 3): its tab there opens the same route.
  await page.goto('/analytics/reports');
  await page
    .getByRole('group', { name: 'Screens in How the month went', exact: true })
    .getByRole('button', { name: 'Money', exact: true })
    .click();
  await expect(page).toHaveURL(/\/analytics\/cost$/);
  // Money Matters is a v2 page (ticket 679): its own title, in the v2 shell.
  await expect(page.getByRole('heading', { level: 1, name: 'Money Matters' })).toBeVisible();
});

test('Ctrl K opens a search over the real routes and Enter goes there', async ({ page }, info) => {
  if (info.project.name === 'chromium') await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'head');
  await page.goto('/analytics/reports');

  // Wait for the shell to mount so the key listener exists. A phone has no keyboard, so it clicks Search.
  const search = page.getByRole('button', { name: /^Search/ });
  await expect(search).toBeVisible();
  if (info.project.name === 'chromium') await page.keyboard.press('Control+k');
  else await search.click();
  const palette = page.getByRole('dialog', { name: 'Search sections and screens', exact: true });
  await expect(palette).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Type a section or screen name' })).toBeFocused();
  await page.keyboard.type('mttr');
  await expect(palette.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/analytics\/breakdowns\?screen=a3-mttr-mtbf$/);
  await expect(page.getByRole('heading', { level: 1, name: 'MTTR and MTBF' })).toBeVisible();
  // On a phone the rail lives in the menu drawer: open it first.
  if (info.project.name !== 'chromium')
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(
    page
      .getByRole('navigation', { name: 'Analytics', exact: true })
      .getByRole('link', { name: 'Why machines stop', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  if (info.project.name !== 'chromium') await page.keyboard.press('Escape');

  // Esc closes it and the focus goes back to the Search button.
  await page.getByRole('button', { name: /^Search/ }).click();
  await expect(palette).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(palette).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Search/ })).toBeFocused();
});

test('on a phone the menu is a drawer that closes on a choice and on Escape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page, 'head');
  await page.goto('/analytics/reports');

  const menu = page.getByRole('navigation', { name: 'Analytics', exact: true });
  await expect(menu).toBeHidden();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('link', { name: 'What needs me now', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await menu.getByRole('link', { name: 'How the month went', exact: true }).click();
  await expect(page).toHaveURL(/\/analytics\/reports$/);
  await expect(menu).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('a login the engine refuses has the Guide in the header\'s "?" and the way out to the desk', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'op');
  await page.goto('/analytics/guide');
  const guide = page.locator('header.v2-header').getByRole('link', { name: 'Guide', exact: true });
  await expect(guide).toHaveAttribute('aria-current', 'page');
  // The Guide left the rail (ADR 0072 decision 5). A floor login's rail holds the floor and the live board, and the
  // Guide page still adds the way out to the desk, as v1 did.
  const menu = page.getByRole('navigation', { name: 'Analytics', exact: true });
  await expect(menu.getByRole('link')).toHaveText(['Floor', 'Live board', 'Desk']);
});
