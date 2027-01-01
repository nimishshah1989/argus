import { expect, test } from './test.js';
import { floorMachine, signIn } from './fixtures.js';

/**
 * Step 1 has no Speak button for now (ADR 0411, Nimish 1 Jan 2027: spoken machine names came out wrong on Cosmos).
 * The machine is typed or picked, and typing it without the dash or leading zeros finds it. Step 3 keeps Speak for
 * the problem. Slot 10 is this spec's own floor machine.
 */
test('Step 1 has no Speak button and a code typed loosely finds the machine', async ({
  page,
}, testInfo) => {
  const machine = floorMachine(10, testInfo.project.name);
  // "FL-1100" typed as " fl 01100 ": no dash, lower case, a leading zero and spaces
  const loose = ` ${machine.code.replace(/^([A-Z]+)-/, '$1 0').toLowerCase()} `;
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'op');
  await page.goto('/floor');
  await expect(page.getByRole('heading', { name: 'Which machine?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Speak', exact: true })).toHaveCount(0);
  await page.getByLabel('Find a machine').fill(loose);
  await page
    .getByRole('button', { name: new RegExp(`^${machine.code}`) })
    .first()
    .click();
  await page.getByRole('button', { name: /^Machine has stopped/ }).click();
  await expect(page.getByRole('button', { name: 'Speak', exact: true })).toBeVisible();
});
