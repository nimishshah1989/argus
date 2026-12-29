import type { Page } from '@playwright/test';
import { expect, test } from './test.js';
import { MACHINES, apiFetch, apiLogin, signIn } from './fixtures.js';

/** Ticket 77b: Settings -> Machines can leave a machine out of production data; the change is saved and survives a reload. */

// On = counted (29 Dec, Nimish: the switch and its words say what is true now).
const SWITCH = (code: string) => `Counted in production data: ${code}`;
/** The kit table shows ten rows a page (ADR 0036); the plant has more machines, so a journey searches for its own. */
const find = (page: Page, code: string) =>
  page.getByRole('searchbox', { name: 'Search code or type', exact: true }).fill(code);

test('an admin switches a machine out of production data and it stays out after a reload', async ({
  page,
}, testInfo) => {
  const wide = testInfo.project.name === 'chromium';
  const machine = MACHINES[wide ? 6 : 7]!;
  if (wide) await page.setViewportSize({ width: 1440, height: 900 });
  else await page.setViewportSize({ width: 360, height: 800 });
  await signIn(page, 'admin');
  await page.goto('/settings/machines?all=1');
  await expect(
    page.getByText('keeps its breakdowns recorded, and they count in manpower hours', {
      exact: false,
    }),
  ).toBeVisible();

  await find(page, machine.code);
  const toggle = page.getByRole('switch', { name: SWITCH(machine.code), exact: true });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  const box = await toggle.boundingBox();
  if (!box) throw new Error('Visible switch has no bounding box');
  expect(box.height).toBeGreaterThanOrEqual(44);
  await toggle.focus();
  await page.keyboard.press('Space');

  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('Not in production data', { exact: true })).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: '1 machine not counted', exact: true }),
  ).toBeVisible();

  await page.reload();
  await find(page, machine.code);
  const again = page.getByRole('switch', { name: SWITCH(machine.code), exact: true });
  await expect(again).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('Not in production data', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: '1 machine not counted', exact: true }).click();
  // One machine left in the list: one production switch (its live-board switch sits beside it, S85).
  await expect(page.getByRole('switch', { name: /^Counted in production data/ })).toHaveCount(1);

  // Kit chips are radio-like (a pressed chip stays pressed); with no filter the first chip is
  // 'all', labelled only by its count, so take it by position in the chip row that holds the flag.
  await page
    .locator('.v2-chips')
    .filter({ has: page.getByRole('button', { name: '1 machine not counted', exact: true }) })
    .getByRole('button')
    .first()
    .click();
  await again.click(); // back in: leaves the plant as the other journeys expect it
  await expect(again).toHaveAttribute('aria-checked', 'true');
  // Back in, the flag chip goes: it shows only when it names a machine, never "0 machines not counted" (ADR 0352).
  await expect(
    page.getByRole('button', { name: '1 machine not counted', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: '0 machines not counted', exact: true }),
  ).toHaveCount(0);
});

test('a failed save puts the switch back and says so', async ({ page }, testInfo) => {
  const machine = MACHINES[testInfo.project.name === 'chromium' ? 8 : 9]!;
  await page.route('**/api/v1/machines/*/production-data', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }),
  );
  await signIn(page, 'admin');
  await page.goto('/settings/machines?all=1');
  await find(page, machine.code);
  const toggle = page.getByRole('switch', { name: SWITCH(machine.code), exact: true });
  await toggle.click();
  await expect(page.getByRole('alert').filter({ hasText: machine.code })).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
});

test('an operator does not get the switch, and the server refuses the change', async ({
  page,
}, testInfo) => {
  const machine = MACHINES[testInfo.project.name === 'chromium' ? 6 : 7]!;
  await signIn(page, 'op');
  await page.goto('/settings/machines?all=1');
  await expect(page.getByText('No settings access', { exact: true })).toBeVisible();
  await expect(page.getByRole('switch')).toHaveCount(0);
  const token = await apiLogin('op');
  const reply = await apiFetch(`/api/v1/machines/${machine.id}/production-data`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ excludedFromProduction: true }),
  });
  expect(reply.status).toBe(403);
});
