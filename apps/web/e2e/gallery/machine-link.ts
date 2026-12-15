import { expect, type Locator, type Page } from '@playwright/test';

const stayed = (page: Page) =>
  page.evaluate(() => (window as unknown as { galleryStayed?: boolean }).galleryStayed === true);

/**
 * The address is the machine's one page and nothing is in the drawer (ADR 0085). The gallery has no server behind that
 * page, so the specs check where a press lands, not what the page then shows.
 */
export async function onMachinePage(page: Page, code: string) {
  await expect
    .poll(() => {
      const { pathname, search } = new URL(page.url());
      return pathname + search;
    })
    .toBe(`/analytics/machines/${code}`);
  await expect(page.locator('aside.v2-drawer')).toHaveAttribute('inert', '');
}

/**
 * Pressing a machine (its name, its row, its square) goes to the machine's page through the router, with no reload and
 * no drawer; Back returns to the address it was pressed on, still with no drawer of its own.
 */
export async function pressGoesToMachinePage(page: Page, control: Locator, code: string) {
  const from = page.url();
  await page.evaluate(() => {
    (window as unknown as { galleryStayed?: boolean }).galleryStayed = true;
  });
  await control.click();
  await onMachinePage(page, code);
  expect(await stayed(page)).toBe(true);
  await page.goBack();
  await expect(page).toHaveURL(from);
  expect(await stayed(page)).toBe(true);
}

/** A machine's name is a real link to its page: the address is in its `href`, and a press goes there. */
export async function machineLinkGoesToPage(page: Page, link: Locator, code: string) {
  await expect(link).toHaveAttribute('href', `/analytics/machines/${code}`);
  await pressGoesToMachinePage(page, link, code);
}
