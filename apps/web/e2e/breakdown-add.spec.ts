import { expect, test } from './test.js';
import { MACHINES, signIn } from './fixtures.js';
import { choose } from './choose.js';

/**
 * Bhaven's review row 58 (ADR 0212): "+ Add breakdown" on the Breakdown log opens the old form's fields; saving files
 * the breakdown closed with its report, and its ticket opens.
 */
test('adds a breakdown by hand from the Breakdown log', async ({ page }, testInfo) => {
  const machine = MACHINES[testInfo.project.name === 'phone' ? 3 : 2];
  if (!machine) throw new Error('No machine for the add-breakdown spec');
  // A day long past, at a minute of its own, so a retry never overlaps the first try's breakdown.
  const minute = String(Math.floor(Math.random() * 50)).padStart(2, '0');
  const hour = String(8 + Math.floor(Math.random() * 8)).padStart(2, '0');
  const problem = `Coolant pump hand entry ${hour}${minute}`;

  await signIn(page, 'admin');
  await page.goto('/analytics/breakdowns');
  await page.getByRole('link', { name: '+ Add breakdown', exact: true }).click();
  await expect(page).toHaveURL(/\/analytics\/breakdowns\/new$/);
  const form = page.getByRole('form', { name: 'Add a breakdown' });
  const save = form.getByRole('button', { name: 'Save breakdown', exact: true });
  await expect(save).toBeDisabled();

  await choose(form.getByLabel('Machine ID'), { label: machine.code });
  await expect(form.getByLabel('Category', { exact: true })).toHaveValue(machine.category);
  await form.getByLabel('Date').fill('2026-03-11');
  await form.getByLabel('Time it stopped').fill(`${hour}:${minute}`);
  await form.getByLabel('Problem description').fill(problem);
  await choose(form.getByLabel('Observed By'), { label: 'Setter' });
  await form.getByLabel('Corrective Action').fill('Changed the pump seal');
  await form.getByLabel('Machine downtime (min)').fill('75');
  await form.getByLabel('Response time (min)').fill('15');
  await choose(form.getByLabel('Breakdown Category'), { index: 1 });
  await choose(form.getByLabel('Maintenance Code'), { index: 1 });
  await form.getByLabel('Spare Used (optional)').fill('Pump seal');
  await expect(save).toBeEnabled();
  await save.click();

  await expect(page).toHaveURL(/\/desk\/[0-9a-f-]{36}/);
  await expect(page.getByText(problem).first()).toBeVisible();
  await expect(page.locator('header').getByText('Closed', { exact: true })).toBeVisible();
});

test('the form is only for a login that may file a breakdown late', async ({ page }) => {
  await signIn(page, 'op');
  await page.goto('/analytics/breakdowns/new');
  await expect(page.getByRole('form', { name: 'Add a breakdown' })).toHaveCount(0);
});
