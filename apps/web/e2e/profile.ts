import type { Page } from '@playwright/test';

/**
 * Bhaven's review row 21: the Guide and Settings left the header's "?" for the signed-in person's profile menu at the
 * top right. Opens it and gives back the sheet, where the Guide and Settings links sit.
 */
export async function openProfile(page: Page) {
  await page.locator('header.v2-header .v2-profile-btn').click();
  return page.getByRole('dialog');
}
