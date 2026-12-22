import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockPlant } from './plant-mock.js';

/**
 * The browser board at desktop widths (bug, Nimish on staging 26 Nov): the page is one stack, as the S30 wireframe's
 * browser view draws it. Every block spans the page, nothing leaves the window, the three status columns sit side by
 * side, and the age buckets and day tiles neither overlap nor wrap a word per line. No database: the API is answered
 * in the browser.
 */
const WIDTHS = [1440, 1920];

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  if (!b) throw new Error('not laid out');
  return b;
}

async function openBoard(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 1000 });
  await mockPlant(page);
  await page.goto('/desk/board');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('[data-testid^=summary-]').first()).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
}

for (const width of WIDTHS) {
  test.describe(`live board at ${width} px`, () => {
    test('every block of the page spans its width and stays inside the window', async ({
      page,
    }) => {
      await openBoard(page, width);
      const main = await box(page.locator('main'));
      expect(main.x + main.width).toBeLessThanOrEqual(width);
      const blocks = await page.locator('main > *').all();
      expect(blocks.length).toBeGreaterThanOrEqual(5);
      for (const block of blocks) {
        const b = await box(block);
        const label = await block.evaluate((e) => e.outerHTML.slice(0, 80));
        // Narrower than 80% of the page is a squeezed grid track, not the one-column stack.
        expect(b.width, label).toBeGreaterThan(main.width * 0.8);
        expect(b.x + b.width, label).toBeLessThanOrEqual(width);
      }
    });

    test('the three status columns sit side by side across the page', async ({ page }) => {
      await openBoard(page, width);
      const main = await box(page.locator('main'));
      const cols = await page.locator('main section:has(table)').all();
      expect(cols).toHaveLength(3);
      const [a, b, c] = await Promise.all(cols.map(box));
      expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
      expect(Math.abs(b!.y - c!.y)).toBeLessThan(2);
      expect(c!.x + c!.width - a!.x).toBeGreaterThan(main.width * 0.8);
    });

    // Row 88 (22 Dec): the age buckets and day tiles left the browser board; its summary strip leads instead.
    test('the four summary tiles sit in one row and none is squeezed', async ({ page }) => {
      await openBoard(page, width);
      const tiles = await Promise.all(
        (await page.locator('main .v2-kpi[role=group]').all()).map(box),
      );
      expect(tiles).toHaveLength(4);
      for (const tile of tiles) {
        expect(tile.width).toBeGreaterThan(200);
        expect(Math.abs(tile.y - tiles[0]!.y)).toBeLessThan(2);
      }
    });
  });
}
