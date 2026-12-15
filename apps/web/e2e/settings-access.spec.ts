import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, test } from './test.js';
import { apiFetch, apiLogin, signIn } from './fixtures.js';

/**
 * Who sees what (S65, ADR 0130): the admin makes a role of the plant's own, sets a level per part of the app, sees
 * the change in the log, looks at the app as that role, and deletes it. Only a role made in this test is touched:
 * the built-in roles are shared by every other spec on this worker's plant.
 */
interface Role {
  key: string;
  name: string | null;
  capabilities: string[];
}

async function roles(token: string): Promise<Role[]> {
  const res = await apiFetch('/api/v1/access', { headers: { authorization: `Bearer ${token}` } });
  expect(res.status).toBe(200);
  return ((await res.json()) as { roles: Role[] }).roles;
}

/** Looks at the app as the role: the bar on every page, what is offered, and Stop. */
async function looksAs(page: Page, name: string): Promise<void> {
  // Looking as the role: the bar says so on every page, and Stop comes back here.
  await page.getByRole('button', { name: `See the app as ${name}` }).click();
  await expect(page.getByText(`You are seeing the app as ${name}`)).toBeVisible();
  // What is offered follows what the role holds, not the built-in role it works like: this role holds no
  // Settings right, so Settings is refused to it, and it was given Analytics, so Analytics opens.
  await page.goto('/settings/machines');
  await expect(page.getByRole('heading', { name: 'No settings access' })).toBeVisible();
  await page.goto('/analytics/today');
  await expect(page.getByText(`You are seeing the app as ${name}`)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Today', exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.waitForURL(/\/settings\/access$/);
  await expect(page.getByText(`You are seeing the app as ${name}`)).toHaveCount(0);
}

test('the admin makes a role, sets its levels, looks as it, and deletes it', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'one journey on the wide layout');
  const name = `Stores ${randomUUID().slice(0, 6)}`;
  await signIn(page, 'admin');
  await page.goto('/settings/access');
  await expect(page.getByRole('heading', { name: 'Who sees what', level: 2 })).toBeVisible();

  await page.getByRole('button', { name: 'Add a role', exact: true }).click();
  await page.getByLabel('Role name', { exact: true }).fill(name);
  await page.getByLabel('Works like', { exact: true }).selectOption('technician');
  await page.getByRole('button', { name: 'Add role', exact: true }).click();
  const panel = page.getByRole('region', { name });
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Works like Technician')).toBeVisible();

  // Tickets: view only. Money: view. Nothing is sent until Save.
  await panel
    .getByRole('group', { name: `Tickets for ${name}` })
    .getByRole('button', { name: 'View' })
    .click();
  await panel
    .getByRole('group', { name: `Money for ${name}` })
    .getByRole('button', { name: 'View' })
    .click();
  await expect(panel.getByText('You have changes that are not saved.')).toBeVisible();
  await panel.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(panel.getByText(`Saved. ${name} now follows this map.`)).toBeVisible();

  const token = await apiLogin('admin');
  const made = (await roles(token)).find((r) => r.name === name)!;
  expect(made.capabilities).toContain('money.view');
  expect(made.capabilities).not.toContain('tickets.work');
  expect(made.capabilities).not.toContain('tickets.raise');
  expect(made.capabilities).toContain('tickets.diagnosis');

  // The whole map: the same role's Analytics cell, changed on the table, is saved at once.
  await page.getByRole('combobox', { name: `Analytics for ${name}` }).selectOption('view');
  await expect(page.getByText(`Saved. ${name}: Analytics is now View.`)).toBeVisible();
  expect((await roles(token)).find((r) => r.name === name)!.capabilities).toContain(
    'analytics.view',
  );

  // The change log names the role, who changed it and what was taken away.
  const log = page.locator('section', {
    has: page.getByRole('heading', { name: 'Changes to the access map' }),
  });
  await expect(log.getByText('Role changed').first()).toBeVisible();
  await expect(
    log.getByText(/Taken away: .*Start, join, pause and hand over work/).first(),
  ).toBeVisible();

  await looksAs(page, name);

  // An unused role made here can go; the built-in ones never offer Delete.
  await page.getByRole('button', { name, exact: true }).click();
  await page
    .getByRole('region', { name })
    .getByRole('button', { name: 'Delete this role' })
    .click();
  await expect(page.getByRole('button', { name: new RegExp(`^${name}`) })).toHaveCount(0);
  expect((await roles(token)).some((r) => r.name === name)).toBe(false);
});

test('a login that may not change the access map is not offered the page', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'one journey on the wide layout');
  await signIn(page, 'asha');
  await page.goto('/settings/access');
  await expect(page.getByRole('link', { name: 'Who sees what' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No settings access' })).toBeVisible();
});
