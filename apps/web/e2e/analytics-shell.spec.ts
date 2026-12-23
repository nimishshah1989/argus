import { expect, test } from './test.js';
import { signIn } from './fixtures.js';
import { openProfile } from './profile.js';

/** The Reports entry's tab row, named by its question. */
const REPORTS_ROW = 'Screens in How the month and the year went';

/**
 * Ticket 86a: the approved navigation map on the real analytics screens. The shell is a frame: the screens
 * inside keep their own journeys (the other analytics specs), so this one checks the frame alone. It stands on the
 * annual report, the last page to leave the v1 frame (ticket 765): the v1 header's disabled Period picker went with it,
 * and each report now prints its own period line (analytics-reports.spec.ts).
 */
/**
 * The menu of floor words (ADR 0086) in the approved order (ADR 0230): seven sections, Spares listed under Machines and
 * nothing else grouped (Park for later left the menu, ADR 0320), then the desk. The sidebar (ADR 0234) and the phone
 * menu list the same links.
 */
const MENU = [
  'Today',
  'Breakdowns',
  'Machines',
  'Spares',
  'PM',
  'Team',
  'Reports',
  'Chat',
  'Desk',
];

test('a head sees the menu in the floor’s words, the Guide in the header, and tabs inside a section', async ({
  page,
}, testInfo) => {
  const wide = testInfo.project.name === 'chromium';
  if (wide) await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'head');
  await page.goto('/analytics/reports?screen=annual-report');
  if (!wide) await page.getByRole('button', { name: 'Menu', exact: true }).click();

  const menu = page.getByRole('navigation', { name: 'Analytics', exact: true });
  await expect(menu.getByRole('link')).toHaveText(MENU);
  await expect(menu.getByRole('link', { name: 'Reports', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  if (!wide) await page.keyboard.press('Escape');
  // Bhaven's review row 21: the Guide sits in the profile menu, not as a "?" in the header.
  await expect(
    page.locator('header.v2-header').getByRole('link', { name: 'Guide', exact: true }),
  ).toHaveCount(0);
  const profile = await openProfile(page);
  await expect(profile.getByRole('link', { name: 'Guide', exact: true })).toHaveAttribute(
    'href',
    '/analytics/guide',
  );
  await page.keyboard.press('Escape');
  if (!wide) await page.getByRole('button', { name: 'Menu', exact: true }).click();

  // How the month went marks its own tab on the annual report: one row, the question's own tabs (ADR 0078).
  const reports = page.getByRole('group', { name: REPORTS_ROW, exact: true });
  // Money and Forecast moved into the Breakdown explorer's second row (Bhaven's review rows 59, 65).
  await expect(reports.getByRole('button')).toHaveText(['Monthly', 'Annual']);
  await expect(reports.getByRole('button', { name: 'Annual', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Team opens Manpower, its one page, under its question; an entry with one page draws no tab row, Team has two (ADR 0086).
  await menu.getByRole('link', { name: 'Team', exact: true }).click();
  await expect(page).toHaveURL(/\/analytics\/breakdowns\?screen=a4-manpower$/);
  await expect(page.getByTestId('page-question')).toHaveText('Is the team coping');
  await expect(
    page
      .getByRole('group', { name: 'Screens in Is the team coping', exact: true })
      .getByRole('button'),
  ).toHaveText(['Manpower', 'Manpower planner', 'Work flow']);
  // PM opens PM dates (the calendar is its second tab), and Breakdowns opens the log, first in its row. A phone's menu closes on
  // each move, so it opens again first.
  if (!wide) await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await menu.getByRole('link', { name: 'PM', exact: true }).click();
  await expect(page).toHaveURL(/\/analytics\/pm-dates$/);
  await expect(page.getByTestId('page-question')).toHaveText('Is planned work on time');
  if (!wide) await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await menu.getByRole('link', { name: 'Breakdowns', exact: true }).click();
  await expect(page).toHaveURL(/\/analytics\/breakdowns$/);
  await expect(
    page
      .getByRole('group', { name: 'Screens in Why machines stop', exact: true })
      .getByRole('button'),
  ).toHaveText(['Breakdown log', 'Breakdown explorer', 'Problems', 'Why-Why', 'Compare']);
  // Money Matters sits in the Breakdown explorer's second row now (Bhaven's review row 65): it opens the same route.
  await page.goto('/analytics/breakdowns?screen=a3-mttr-mtbf');
  await page
    .getByRole('group', { name: 'Pages in Breakdown explorer', exact: true })
    .getByRole('button', { name: 'Money Matters', exact: true })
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
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/analytics\/breakdowns\?screen=a3-mttr-mtbf$/);
  await expect(page.getByRole('heading', { level: 1, name: 'MTTR and MTBF' })).toBeVisible();
  // On a phone the rail lives in the menu drawer: open it first.
  if (info.project.name !== 'chromium')
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(
    page
      .getByRole('navigation', { name: 'Analytics', exact: true })
      .getByRole('link', { name: 'Breakdowns', exact: true }),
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
  await expect(menu.getByRole('link', { name: 'Today', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await menu.getByRole('link', { name: 'Reports', exact: true }).click();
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
  const profile = await openProfile(page);
  await expect(profile.getByRole('link', { name: 'Guide', exact: true })).toHaveAttribute(
    'href',
    '/analytics/guide',
  );
  await page.keyboard.press('Escape');
  // The Guide left the rail (ADR 0072 decision 5). A floor login's rail holds the floor and the live board, and the
  // Guide page still adds the way out to the desk, as v1 did.
  const menu = page.getByRole('navigation', { name: 'Analytics', exact: true });
  await expect(menu.getByRole('link')).toHaveText(['Floor', 'Chat', 'Live board', 'Desk']);
});
