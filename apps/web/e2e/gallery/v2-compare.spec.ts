import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { machineLinkGoesToPage } from './machine-link.js';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const drawer = (page: Page) => page.locator('aside.v2-drawer');

async function open(page: Page, theme = 'light', width = 1440) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('about:blank');
  await page.goto(`/gallery?view=v2-compare&theme=${theme}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Compare machines', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('more hours')).toBeVisible();
}

test('Compare: the verdict is up, the two boxes line up row for row, a machine chip is a link to its page, Back returns', async ({
  page,
}) => {
  await open(page);
  const boxes = page.locator('section.v2-compare');
  await expect(boxes).toHaveCount(2);
  const tops = async (n: number) =>
    boxes
      .nth(n)
      .locator('.v2-compare-row')
      .evaluateAll((rows) => rows.map((r) => Math.round(r.getBoundingClientRect().top)));
  expect(await tops(0)).toEqual(await tops(1));
  await machineLinkGoesToPage(
    page,
    boxes.nth(1).getByRole('link', { name: 'VC-18', exact: true }),
    'VC-18',
  );
  await expect(drawer(page)).toHaveAttribute('inert', '');
});

test('Compare: picking another machine changes the pair, and the fix is added in one press', async ({
  page,
}) => {
  await open(page);
  // One row (Bhavin, 23 Dec): the picked machines are chips; remove one, then add another from the same field.
  await page.getByRole('button', { name: 'Remove VC-18', exact: true }).click();
  await page.getByRole('combobox', { name: 'Add a machine', exact: true }).selectOption('VC-94');
  await expect(page).toHaveURL(/b=VC-94/);
  await expect(page.locator('section.v2-compare').nth(1)).toHaveAttribute('aria-label', 'VC-94');
  await page.getByRole('button', { name: 'Add the fix to Team Focus' }).click();
  await expect(page.getByText('Added to Team Focus')).toBeVisible();
});

for (const theme of ['light', 'dark']) {
  test(`Compare: axe finds nothing in ${theme}, with the Why and the drawer open`, async ({
    page,
  }) => {
    await open(page, theme);
    await page.getByRole('button', { name: /^Why/ }).click();
    // A machine has no drawer (ADR 0085); the Why names each machine's cell, which still has one.
    await page.locator('.v2-verdict').getByRole('button', { name: 'Cell 5', exact: true }).click();
    await expect(page).toHaveURL(/[?&]drawer=cell:/);
    await expect(drawer(page)).toHaveAttribute('aria-label', 'Cell 5');
    await expect(drawer(page).getByText('Machines that cost the most hours')).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  });
}
