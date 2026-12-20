import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { machineLinkGoesToPage } from './machine-link.js';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
test.use({ trace: 'retain-on-failure' });

const drawer = (page: Page) => page.locator('aside.v2-drawer');

async function open(page: Page, theme = 'light') {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('about:blank');
  await page.goto(`/gallery?view=v2-category-cell&theme=${theme}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Category and cell' })).toBeVisible();
  await expect(
    page.getByText(
      'Vertical Machining Center has the most breakdown hours: 1,057.79 hrs, 34.57% of the total.',
    ),
  ).toBeVisible();
}

/** A machine's name in a table is a link to the machine's page, never a drawer (ADR 0085); Back returns to the table. */
async function machineChipGoesToPage(page: Page, region: string, code: string) {
  const link = page
    .getByRole('region', { name: region, exact: true })
    .getByRole('link', { name: code, exact: true })
    .first();
  await machineLinkGoesToPage(page, link, code);
  await expect(drawer(page)).toHaveAttribute('inert', '');
}

test('Category and cell: eight charts, the summary tables and one table of 125 machines; a machine chip is a link to its page', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('[data-chart-state]')).toHaveCount(8);
  for (const chart of await page.locator('[data-chart-state]').all())
    await expect(chart).toHaveAttribute('data-chart-state', 'ready');
  const machines = page.getByRole('region', { name: 'Machine-Level Detail', exact: true });
  // All 125 are in the table: the first 50 drawn, the rest as its own scroll nears the end (review row 33).
  await expect(machines.locator('tbody tr')).toHaveCount(50);
  await expect
    .poll(async () => {
      await machines.locator('.v2-table-scroll').evaluate((box) => {
        box.scrollTop = box.scrollHeight;
      });
      return machines.locator('tbody tr').count();
    })
    .toBe(125);
  await expect(machines.getByText('Rows: 125')).toBeVisible();
  await machineChipGoesToPage(page, 'Machine-Level Detail', 'TC-5');
});

test('Category and cell: a category chip narrows the machines to it', async ({ page }) => {
  await open(page);
  const machines = page.getByRole('region', { name: 'Machine-Level Detail', exact: true });
  await machines.getByRole('button', { name: 'Turning Center', exact: true }).first().click();
  await expect(machines.getByText('Rows: 38')).toBeVisible();
});

for (const theme of ['light', 'dark']) {
  test(`Category and cell: axe finds nothing in ${theme}`, async ({ page }) => {
    await open(page, theme);
    const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  });
}
