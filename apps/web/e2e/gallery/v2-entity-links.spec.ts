import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { machineLinkGoesToPage, onMachinePage, pressGoesToMachinePage } from './machine-link.js';

const PAGE = '/gallery?view=v2-dashboard';
const AXIS = 'Stop axis motor and encoder failures';
const drawer = (page: Page) => page.locator('aside.v2-drawer');
const decision = (page: Page) => page.locator('article.v2-decision').first();
/** A cell, a person or a decision: a button that opens the drawer. */
const chip = (scope: ReturnType<Page['locator']>, name: string) =>
  scope.getByRole('button', { name, exact: true });
/** A machine: a link to its one page, never the drawer (ADR 0085). */
const machine = (scope: ReturnType<Page['locator']>, code: string) =>
  scope.getByRole('link', { name: code, exact: true });

/** The page on a blank history entry, so "Back" past the first step is visible as leaving the gallery. */
async function open(page: Page, url = PAGE) {
  await page.goto('about:blank');
  await page.goto(url);
  // The pointer starts at the page's top left corner, over the slim rail, which then slides open over the page's edge
  // (Bhaven's review row 23); a person reading the page has it over the page.
  await page.mouse.move(720, 450);
  await expect(page.getByRole('heading', { level: 1, name: 'Today', exact: true })).toBeVisible();
  await expect(page.getByText('November is')).toBeVisible();
}
const closed = async (page: Page) => {
  await expect(drawer(page)).toHaveAttribute('inert', '');
  await expect(page).not.toHaveURL(/drawer=/);
};
const params = (page: Page) => new URL(page.url()).searchParams;

test.use({ viewport: { width: 1440, height: 900 } });

test('a machine chip is a link to that machine’s page and opens no drawer; Back is the page as before; Forward returns to the machine', async ({
  page,
}) => {
  await open(page);
  await machineLinkGoesToPage(page, machine(decision(page), 'VC-67'), 'VC-67');
  await closed(page);
  expect(params(page).get('view')).toBe('v2-dashboard');
  await expect(page.getByRole('heading', { level: 1, name: 'Today', exact: true })).toBeVisible();
  await page.goForward();
  await onMachinePage(page, 'VC-67');
  await page.goBack();
  await page.goBack();
  expect(page.url()).toBe('about:blank');
});

test('a pasted link that asks for a machine in the drawer lands on the machine’s page, with no drawer and no step added', async ({
  page,
}) => {
  await page.goto('about:blank');
  await page.goto(`${PAGE}&drawer=machine:TC-4`);
  await onMachinePage(page, 'TC-4');
  await expect(page).not.toHaveURL(/drawer=/);
  await page.goBack();
  expect(page.url()).toBe('about:blank');
});

test('a person chip opens that person; Back closes it and the page is as before; Forward reopens it', async ({
  page,
}) => {
  await open(page);
  await chip(decision(page), 'Arjun V').click();
  await expect(drawer(page)).toHaveAttribute('aria-label', 'Arjun V');
  await expect(page).toHaveURL(/[?&]drawer=person:arjun-v$/);
  expect(params(page).get('view')).toBe('v2-dashboard');
  await expect(drawer(page).getByText('Senior technician')).toBeVisible();
  await page.goBack();
  await closed(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Today', exact: true })).toBeVisible();
  await page.goForward();
  await expect(drawer(page)).toHaveAttribute('aria-label', 'Arjun V');
});

for (const how of ['its Back button', 'Esc', 'the browser Back']) {
  test(`${how} closes the drawer in one history step, with no dead Back entry`, async ({
    page,
  }) => {
    await open(page);
    await chip(decision(page), 'Arjun V').click();
    await expect(drawer(page)).toHaveAttribute('aria-label', 'Arjun V');
    if (how === 'its Back button') await drawer(page).getByRole('button', { name: 'Back' }).click();
    else if (how === 'Esc') await page.keyboard.press('Escape');
    else await page.goBack();
    await closed(page);
    if (how === 'Esc') await expect(chip(decision(page), 'Arjun V')).toBeFocused();
    await page.goBack();
    expect(page.url()).toBe('about:blank');
  });
}

test('a pasted link opens the drawer, and ✕ removes it without leaving the page or adding a step', async ({
  page,
}) => {
  await open(page, `${PAGE}&drawer=cell:Cell%205`);
  await expect(drawer(page)).toHaveAttribute('aria-label', 'Cell 5');
  await drawer(page).getByRole('button', { name: 'Back' }).click();
  await closed(page);
  expect(params(page).get('view')).toBe('v2-dashboard');
  await page.goBack();
  expect(page.url()).toBe('about:blank');
});

test('another chip while one is open swaps the content, and one Back closes however many were visited', async ({
  page,
}) => {
  await open(page);
  await chip(decision(page), 'Arjun V').click();
  await expect(drawer(page)).toHaveAttribute('aria-label', 'Arjun V');
  await chip(drawer(page), AXIS).click();
  await expect(drawer(page)).toHaveAttribute('aria-label', AXIS);
  await expect(drawer(page).getByRole('button', { name: 'Assign a root-cause fix' })).toBeVisible();
  await chip(drawer(page), 'Arjun V').first().click();
  await expect(drawer(page)).toHaveAttribute('aria-label', 'Arjun V');
  await page.goBack();
  await closed(page);
});

test('a machine named inside an open drawer goes to its page, and Back returns to that drawer', async ({
  page,
}) => {
  await open(page, `${PAGE}&drawer=cell:Cell%205`);
  await expect(drawer(page)).toHaveAttribute('aria-label', 'Cell 5');
  const inside = machine(drawer(page), 'VC-67');
  await expect(inside).toHaveAttribute('href', '/analytics/machines/VC-67');
  await inside.click();
  await onMachinePage(page, 'VC-67');
  await page.goBack();
  await expect(page).toHaveURL(/[?&]drawer=cell:Cell(%20| )5$/);
  await expect(drawer(page)).toHaveAttribute('aria-label', 'Cell 5');
  await expect(drawer(page).getByText('Machines that cost the most hours')).toBeVisible();
});

test('a chip in a clickable row opens its own thing, not the row’s item', async ({ page }) => {
  await open(page);
  const table = page.getByRole('region', { name: 'Machines' });
  await chip(table.locator('tbody tr').first(), 'Cell 4').click();
  await expect(drawer(page)).toHaveAttribute('aria-label', 'Cell 4');
  await expect(page.locator('tr[data-selected="true"]')).toHaveCount(0);
});

test('a decision opens with its Decide button and has its full page; a row goes to its machine’s page', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: AXIS }).click();
  await expect(page).toHaveURL(/drawer=decision:axis$/);
  await expect(drawer(page).getByRole('button', { name: 'Assign a root-cause fix' })).toBeVisible();
  // The decision is the full page (ADR 0170): no link that opens the same decision again somewhere else.
  await expect(drawer(page).getByRole('link', { name: 'Open full page' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await closed(page);
  await pressGoesToMachinePage(page, page.getByRole('button', { name: 'Open TC-56' }), 'TC-56');
});

test('a thing that is not there says so inside the drawer, and an unknown kind opens nothing', async ({
  page,
}) => {
  await open(page, `${PAGE}&drawer=cell:NOPE`);
  await expect(drawer(page).getByText('We could not find this one.')).toBeVisible();
  await drawer(page).getByRole('button', { name: 'Back' }).click();
  await closed(page);
  await open(page, `${PAGE}&drawer=widget:1`);
  await expect(drawer(page)).toHaveAttribute('inert', '');
});

test('on a phone the detail covers the page and its Back button stays in reach', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  await chip(decision(page), 'Arjun V').click();
  await expect(drawer(page)).toHaveAttribute('aria-label', 'Arjun V');
  const box = await drawer(page).boundingBox();
  expect(box?.x).toBe(0);
  expect(box?.width).toBe(390);
  await expect(drawer(page).getByRole('button', { name: 'Back' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

for (const theme of ['light', 'dark']) {
  test(`axe finds nothing in ${theme} with a cell, a person and a decision open`, async ({
    page,
  }) => {
    for (const drawerParam of ['cell:Cell%205', 'person:arjun-v', 'decision:axis']) {
      await open(page, `${PAGE}&theme=${theme}&drawer=${drawerParam}`);
      await expect(drawer(page)).not.toHaveAttribute('inert', '');
      await expect(drawer(page).getByRole('heading', { level: 2 })).toBeVisible();
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(
        violations.map((v) => `${drawerParam} ${v.id}: ${v.nodes.map((n) => n.target)}`),
      ).toEqual([]);
    }
  });
}

test('a detail fills the page beside the sidebar at every desktop width, and Back returns to the same scroll (ADR 0170)', async ({
  page,
}) => {
  for (const width of [1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const person = chip(decision(page), 'Arjun V');
    await person.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    await person.click();
    await expect(drawer(page)).toHaveAttribute('aria-label', 'Arjun V');
    const box = await drawer(page).boundingBox();
    // The detail starts where the sidebar ends (ADR 0234).
    const rail = await page.locator('.v2-rail').boundingBox();
    expect(box?.x).toBe(rail?.width);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBe(width);
    await expect(page.locator('main.v2-content')).toHaveAttribute('inert', '');
    await page.goBack();
    await closed(page);
    expect(await page.evaluate(() => scrollY)).toBe(before);
  }
});
