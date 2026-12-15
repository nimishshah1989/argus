import type { Page } from '@playwright/test';
import { expect, test } from './test.js';
import { MACHINES, apiLogin, machineFor, raiseTicketViaApi, signIn } from './fixtures.js';

/**
 * The header search finds the plant's own things, not only pages (thread T1, 14 Dec 2026; Bhavin's "type the machine
 * and get it" box). A machine code typed in the header lands on that machine's one page; a ticket number lands on the
 * ticket at the desk. Nothing is stubbed: the real server answers `GET /api/v1/search`.
 */
const palette = (page: Page) =>
  page.getByRole('dialog', { name: 'Search machines, tickets, people and pages', exact: true });

async function openSearch(page: Page, username: string, at: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, username);
  await page.goto(at);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: /^Search/ }).click();
  await expect(palette(page)).toBeVisible();
}

test('typing a machine code in the header and pressing Enter lands on that machine’s page', async ({
  page,
}) => {
  const machine = MACHINES[2]!;
  await openSearch(page, 'head', '/analytics/today');
  // Typed the way the floor types it: no dash, no capitals, Enter straight away.
  await page.keyboard.type(machine.code.replace('-', '').toLowerCase());
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/analytics/machines/${machine.id}$`));
  await expect(
    page.getByRole('heading', { level: 1, name: machine.code, exact: true }),
  ).toBeVisible();
  await expect(page).not.toHaveURL(/drawer=/);
});

test('the results are grouped, a machine says what it is, and pages are still found', async ({
  page,
}) => {
  await openSearch(page, 'head', '/analytics/machines');
  await page.keyboard.type('VC');
  const list = palette(page).getByRole('listbox');
  await expect(list.getByText('Machines', { exact: true })).toBeVisible();
  const first = list.getByRole('option').first();
  await expect(first).toContainText('VC-1');
  await expect(first).toContainText(/\d+ breakdowns?/);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('mttr');
  await expect(list.getByRole('option')).toHaveCount(1);
  await expect(list.getByRole('option')).toContainText('Screen in');
});

test('a ticket number lands on that ticket at the desk', async ({ page }, testInfo) => {
  const machine = machineFor('desk', testInfo.project.name);
  const token = await apiLogin('op');
  const ticket = await raiseTicketViaApi(token, machine.id, 'Header search finds this ticket');
  await openSearch(page, 'head', '/analytics/today');
  await page.keyboard.type(ticket.ref);
  const option = palette(page).getByRole('option').first();
  await expect(option).toContainText(ticket.ref);
  await expect(option).toContainText('Header search finds this ticket');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/desk/${ticket.id}$`));
});
