import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** The insight blocks on their question pages (ADR 0077), on the gallery's invented plant. */
async function open(page: Page, query: string, width = 1440) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('about:blank');
  await page.goto(`/gallery?view=v2-insights&${query}`);
}

const PAGES = [
  { page: 'explorer', blocks: 6, first: 'Waiting for spares or approval: 27% of the downtime' },
  {
    page: 'register',
    blocks: 4,
    first: 'Of 3 machines fitted, 1 wear out, 1 fail at random and 1 fail soon after repair',
  },
  {
    page: 'manpower',
    blocks: 2,
    first: 'Machines that rely on one person: 1; with nobody active: 1',
  },
  { page: 'checklist', blocks: 1, first: '19% of failure codes on closed breakdowns is missing' },
];

for (const { page: name, blocks, first } of PAGES) {
  test(`${name}: every insight is a finding with its rows in a closed "Show the numbers"`, async ({
    page,
  }) => {
    await open(page, `page=${name}`);
    const section = page.getByRole('region', { name: 'What the records also show' });
    await expect(section).toBeVisible();
    await expect(section.getByRole('heading', { level: 3 })).toHaveCount(blocks);
    await expect(section.getByRole('heading', { level: 3, name: first })).toBeVisible();
    const folds = section.locator('details.v2-show-detail');
    await expect(folds).toHaveCount(blocks);
    for (const fold of await folds.all()) await expect(fold).not.toHaveAttribute('open', '');
    await folds.first().locator('summary').click();
    await expect(folds.first().getByRole('table')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
  });
}

test('thin records: one grey line per insight, no fold and no number it did not count', async ({
  page,
}) => {
  await open(page, 'page=explorer&state=thin', 390);
  const section = page.getByRole('region', { name: 'What the records also show' });
  await expect(section.getByRole('status')).toHaveCount(6);
  await expect(section.locator('details')).toHaveCount(0);
  await expect(
    section.getByText(
      'Where the downtime went: too few records to judge yet (3 of the 20 needed).',
    ),
  ).toBeVisible();
});

test("Today: the server's insight items join the inbox", async ({ page }) => {
  await open(page, 'page=today');
  await expect(page.getByText('Broke again 4 days after its Coolant leak fix')).toBeVisible();
  await expect(page.getByText('Came back')).toBeVisible();
});

for (const theme of ['light', 'dark']) {
  test(`axe finds nothing in ${theme} with a fold open`, async ({ page }) => {
    await open(page, `page=register&theme=${theme}`);
    await page.locator('details.v2-show-detail summary').first().click();
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(results.violations).toEqual([]);
  });
}
