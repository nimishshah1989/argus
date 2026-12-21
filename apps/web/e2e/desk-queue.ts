import type { Page } from '@playwright/test';
import { expect } from './test.js';

/** Desk shows one queue at a time behind segment buttons on a phone; from 1024px wide all three queues sit side by side and the buttons are gone (ADR 0231). */
export function queuesSideBySide(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= 1024;
}

/** Brings a Desk queue into view: taps its segment button on a phone, nothing to do on a desktop. */
export async function openQueue(page: Page, name: RegExp): Promise<void> {
  if (queuesSideBySide(page)) return;
  await page.getByRole('button', { name }).click();
}

/** Breakdowns and Work: one at a time on a phone (the buttons switch them), both at once on a desktop. Ends on Breakdowns. */
export async function listsOneAtATime(
  page: Page,
  breakdownRef: string,
  workRef: string,
): Promise<void> {
  const link = (ref: string) => page.getByRole('link', { name: new RegExp(ref) });
  if (queuesSideBySide(page)) {
    await expect(link(breakdownRef)).toBeVisible();
    await expect(link(workRef)).toBeVisible();
    return;
  }
  const lists = page.getByRole('group', { name: 'Open lists' });
  await expect(lists.getByRole('button', { name: /^Breakdowns \(\d+\)$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(link(breakdownRef)).toBeVisible();
  await expect(link(workRef)).toHaveCount(0);

  await lists.getByRole('button', { name: /^Work \(\d+\)$/ }).click();
  await expect(link(workRef)).toBeVisible();
  await expect(link(breakdownRef)).toHaveCount(0);

  await lists.getByRole('button', { name: /^Breakdowns/ }).click();
}
