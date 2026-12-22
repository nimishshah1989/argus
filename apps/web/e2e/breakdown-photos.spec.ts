import { expect, test } from './test.js';
import { MACHINES, signIn } from './fixtures.js';
import { choose } from './choose.js';

/** A tiny real PNG (1 × 1 pixel), so the browser can draw it and the server knows it as a photo. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * Bhaven's review row 83 (ADR 0215): photos picked on "+ Add breakdown" go up with it and show on its ticket as
 * thumbnails; more can be added on the ticket.
 */
test('photos picked on the add form show on the ticket', async ({ page }, testInfo) => {
  const machine = MACHINES[testInfo.project.name === 'phone' ? 3 : 2];
  if (!machine) throw new Error('No machine for the photos spec');
  const minute = String(Math.floor(Math.random() * 50)).padStart(2, '0');
  const hour = String(8 + Math.floor(Math.random() * 8)).padStart(2, '0');

  await signIn(page, 'admin');
  await page.goto('/analytics/breakdowns/new');
  const form = page.getByRole('form', { name: 'Add a breakdown' });
  await choose(form.getByLabel('Machine ID'), { label: machine.code });
  await form.getByLabel('Date').fill('2026-03-13');
  await form.getByLabel('Time it stopped').fill(`${hour}:${minute}`);
  await form.getByLabel('Problem description').fill(`Chip conveyor jam ${hour}${minute}`);
  await form.getByLabel('Machine downtime (min)').fill('20');
  await choose(form.getByLabel('Breakdown Category'), { index: 1 });
  await choose(form.getByLabel('Maintenance Code'), { index: 1 });
  await form
    .getByLabel('Choose from gallery')
    .setInputFiles({ name: 'conveyor.png', mimeType: 'image/png', buffer: PNG });
  await expect(form.getByRole('listitem')).toHaveCount(1);
  await form.getByRole('button', { name: 'Save breakdown', exact: true }).click();

  await expect(page).toHaveURL(/\/desk\/[0-9a-f-]{36}$/);
  const photos = page.getByRole('list', { name: 'Photos' });
  await expect(photos.getByRole('img')).toHaveCount(1);
  await page.getByLabel('Choose from gallery').setInputFiles({
    name: 'second.png',
    mimeType: 'image/png',
    buffer: Buffer.concat([PNG, Buffer.from('x')]),
  });
  await expect(photos.getByRole('img')).toHaveCount(2);
});

/** Bhaven's review row 53 (ADR 0216): a row of the Breakdown log opens its breakdown, as the old log's row did. */
test('a row of the Breakdown log opens its breakdown', async ({ page }, testInfo) => {
  const machine = MACHINES[testInfo.project.name === 'phone' ? 3 : 2];
  if (!machine) throw new Error('No machine for the log-row spec');
  const minute = String(Math.floor(Math.random() * 50)).padStart(2, '0');
  const hour = String(8 + Math.floor(Math.random() * 8)).padStart(2, '0');
  const problem = `Tool changer stuck ${hour}${minute} ${testInfo.project.name}`;

  await signIn(page, 'admin');
  await page.goto('/analytics/breakdowns/new');
  const form = page.getByRole('form', { name: 'Add a breakdown' });
  await choose(form.getByLabel('Machine ID'), { label: machine.code });
  await form.getByLabel('Date').fill('2026-03-14');
  await form.getByLabel('Time it stopped').fill(`${hour}:${minute}`);
  await form.getByLabel('Problem description').fill(problem);
  await form.getByLabel('Machine downtime (min)').fill('25');
  await choose(form.getByLabel('Breakdown Category'), { index: 1 });
  await choose(form.getByLabel('Maintenance Code'), { index: 1 });
  await form.getByRole('button', { name: 'Save breakdown', exact: true }).click();
  await expect(page).toHaveURL(/\/desk\/[0-9a-f-]{36}$/);
  const ticketUrl = page.url();

  await page.goto('/analytics/breakdowns');
  await page.getByLabel('Search the log').fill(problem);
  await page.getByRole('cell', { name: problem }).first().click();
  await expect(page).toHaveURL(ticketUrl);
});
