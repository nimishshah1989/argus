import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
test.use({ trace: 'retain-on-failure' });

const drawer = (page: Page) => page.locator('aside.v2-drawer');
/** ADR 0072 layer 4: every figure, the engine's chart and every table sit here, closed until the reader opens it. */
const ALL_NUMBERS = 'All the numbers: every figure, chart and table from this page';
const HEADLINE =
  '1,279 breakdowns handled by 13 people and 1 vendor team. 1 of them did 197 (15%), and repairs by 3 of them take twice the team’s time or more.';

async function openAllNumbers(page: Page) {
  await page.locator('summary', { hasText: ALL_NUMBERS }).click();
  await expect(page.locator('details.v2-show-detail', { hasText: ALL_NUMBERS })).toHaveAttribute(
    'open',
    '',
  );
}

async function open(page: Page, theme = 'light') {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('about:blank');
  await page.goto(`/gallery?view=v2-manpower&theme=${theme}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Manpower' })).toBeVisible();
  await expect(page.locator('.v2-lede')).toHaveText(HEADLINE);
}

/** A chip in a table opens its thing in the drawer, which lives in the URL; Back closes it. */
async function chipOpensDrawer(page: Page, region: string, chip: string, url: RegExp) {
  await page
    .getByRole('region', { name: region, exact: true })
    .getByRole('button', { name: chip, exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(url);
  await expect(drawer(page)).not.toHaveAttribute('inert', '');
  await page.goBack();
  await expect(drawer(page)).toHaveAttribute('inert', '');
}

test('Manpower: verdict, Fix first and the switch chart are up; v1’s answer is under Why', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Why?', exact: true }).click();
  await expect(
    page.getByText('Person 11 handled the most breakdowns: 197 of 1279 (15.40%).'),
  ).toBeVisible();
  const fix = page.getByRole('region', {
    name: 'Fix first where the team is stretched or slowed',
    exact: true,
  });
  await expect(fix).toBeVisible();
  await expect(fix.getByRole('listitem')).toHaveCount(3);
  for (const tag of ['Slow repairs', 'Too few hands', 'Hidden load'])
    await expect(fix.getByText(tag, { exact: true })).toBeVisible();
  // One chart above the fold, its measure switched in place; the engine's chart waits closed in All the numbers.
  const measures = page.getByRole('group', { name: 'Measure', exact: true });
  await expect(measures.getByRole('button')).toHaveCount(4);
  await expect(page.locator('[data-chart-state]:visible')).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Breakdowns done', exact: true })).toBeVisible();
  await measures.getByRole('button', { name: 'Average repair time (h)', exact: true }).click();
  await expect(
    measures.getByRole('button', { name: 'Average repair time (h)', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  const mttr = page.getByRole('region', { name: 'Average repair time (h)', exact: true });
  await expect(mttr.locator('[data-chart-state]')).toHaveAttribute('data-chart-state', 'ready');
  for (const label of ['Total Breakdowns', 'Total BD Hours', 'Team Members Tracked'])
    await expect(page.getByRole('region', { name: label, exact: true })).toBeHidden();
});

test('Manpower: a Fix-first card opens its person in the drawer; Back closes it', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('link', { name: 'Open Person 49', exact: true }).click();
  await expect(page).toHaveURL(/[?&]drawer=person:person-49$/);
  await expect(drawer(page)).not.toHaveAttribute('inert', '');
  await page.goBack();
  await expect(drawer(page)).toHaveAttribute('inert', '');
});

test('Manpower: All the numbers holds the three figures, both charts and six tables; a person chip opens the drawer', async ({
  page,
}) => {
  await open(page);
  await openAllNumbers(page);
  for (const label of ['Total Breakdowns', 'Total BD Hours', 'Team Members Tracked'])
    await expect(page.getByRole('region', { name: label, exact: true })).toBeVisible();
  // The switch chart above and the engine's chart inside All the numbers.
  await expect(page.locator('[data-chart-state]')).toHaveCount(2);
  for (const chart of await page.locator('[data-chart-state]').all())
    await expect(chart).toHaveAttribute('data-chart-state', 'ready');
  await expect(page.getByRole('region', { name: 'Specialization', exact: true })).toBeVisible();
  await chipOpensDrawer(page, 'Manpower Table', 'Person 11', /[?&]drawer=person:person-11$/);
});

test('Manpower: the type chips narrow the table to vendors', async ({ page }) => {
  await open(page);
  await openAllNumbers(page);
  const table = page.getByRole('region', { name: 'Manpower Table', exact: true });
  await table.getByRole('button', { name: 'Vendor', exact: true }).click();
  await expect(table.locator('tbody tr').first()).toContainText('Vendor');
});

test('Manpower: the Specialization toggle keeps v1’s fault-code form, which says it is not computed', async ({
  page,
}) => {
  await open(page);
  await openAllNumbers(page);
  const toggle = page.getByRole('group', { name: 'Specialization view', exact: true });
  await expect(toggle.getByRole('button', { name: 'By Category', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('columnheader', { name: 'Turning Cen…', exact: true })).toBeVisible();
  await toggle.getByRole('button', { name: 'By Fault Code', exact: true }).click();
  await expect(page.getByText('Not computed yet', { exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Turning Cen…', exact: true })).toHaveCount(
    0,
  );
  await toggle.getByRole('button', { name: 'By Category', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Turning Cen…', exact: true })).toBeVisible();
});

for (const theme of ['light', 'dark']) {
  test(`Manpower: axe finds nothing in ${theme}, with All the numbers open`, async ({ page }) => {
    await open(page, theme);
    await openAllNumbers(page);
    const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  });
}
