import { expect, test } from './test.js';
import { MACHINES, signIn } from './fixtures.js';
import { choose } from './choose.js';

/**
 * Bhaven's review row 56 (ADR 0214): the admin's Edit on a breakdown opens the old form filled in from its report;
 * saving changes the report and goes back to the ticket.
 */
test('the admin edits a breakdown report in the old form', async ({ page }, testInfo) => {
  const machine = MACHINES[testInfo.project.name === 'phone' ? 3 : 2];
  if (!machine) throw new Error('No machine for the edit-breakdown spec');
  // A day of its own, at a minute of its own, so a retry never overlaps the first try's breakdown.
  const minute = String(Math.floor(Math.random() * 50)).padStart(2, '0');
  const hour = String(8 + Math.floor(Math.random() * 8)).padStart(2, '0');
  const problem = `Way lube hand entry ${hour}${minute}`;

  await signIn(page, 'admin');
  await page.goto('/analytics/breakdowns/new');
  const add = page.getByRole('form', { name: 'Add a breakdown' });
  await choose(add.getByLabel('Machine ID'), { label: machine.code });
  await add.getByLabel('Date').fill('2026-03-12');
  await add.getByLabel('Time it stopped').fill(`${hour}:${minute}`);
  await add.getByLabel('Problem description').fill(problem);
  await add.getByLabel('Machine downtime (min)').fill('40');
  await choose(add.getByLabel('Breakdown Category'), { index: 1 });
  await choose(add.getByLabel('Maintenance Code'), { index: 1 });
  await add.getByRole('button', { name: 'Save breakdown', exact: true }).click();
  await expect(page).toHaveURL(/\/desk\/[0-9a-f-]{36}$/);
  const ticketUrl = page.url();

  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await expect(page).toHaveURL(/\/desk\/[0-9a-f-]{36}\/edit$/);
  const form = page.getByRole('form', { name: 'Edit breakdown' });
  await expect(form.getByLabel('Machine ID')).toHaveValue(machine.code);
  await expect(form.getByLabel('Problem description')).toHaveValue(problem);
  await expect(form.getByLabel('Machine downtime (min)')).toHaveValue('40');
  const save = form.getByRole('button', { name: 'Save changes', exact: true });
  await expect(save).toBeDisabled();

  await form.getByLabel('Problem description').fill(`${problem} edited`);
  await form.getByLabel('Corrective Action').fill('Cleaned the lube line');
  await form.getByLabel('Why it changed (optional)').fill('Paper form said so');
  await expect(save).toBeEnabled();
  await save.click();

  await expect(page).toHaveURL(ticketUrl);
  await expect(page.getByText('Cleaned the lube line').first()).toBeVisible();
});

test('Edit is for the admin only', async ({ page }) => {
  await signIn(page, 'sup');
  await page.goto('/desk/00000000-0000-4000-8000-000000000000/edit');
  await expect(page.getByText('Only an admin can edit a breakdown report.')).toBeVisible();
  await expect(page.getByRole('form', { name: 'Edit breakdown' })).toHaveCount(0);
});
