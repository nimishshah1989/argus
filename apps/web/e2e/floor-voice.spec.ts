import { expect, test } from './test.js';
import { floorMachine, signIn } from './fixtures.js';

/**
 * A whole report by voice (ADR 0175): on Step 1 the operator taps Speak, says the machine, that it has stopped and
 * what is wrong, and lands on the last step with the card filled in to confirm. Typed into the sheet here (no
 * microphone in CI). Slot 10 is this spec's own floor machine.
 */
test('an operator speaks a whole report and confirms the filled card', async ({
  page,
}, testInfo) => {
  const machine = floorMachine(10, testInfo.project.name);
  const digits = machine.code.replace(/^FL-/, '');
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'op');
  await page.goto('/floor');
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.locator('#speak-said').fill(`एफएल ${digits} बंद है, कूलेंट लीक हो रहा है`);
  await sheet.getByRole('button', { name: 'Looks right, use it', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Send: machine has stopped' })).toBeVisible();
  await expect(page.getByText(machine.code, { exact: true })).toBeVisible();
  await expect(page.locator('#floor-problem')).not.toHaveValue('');
  await page.screenshot({ path: testInfo.outputPath('floor-voice-card.png') });
  await page.getByRole('button', { name: 'Send: machine has stopped' }).click();
  await expect(page.getByRole('heading', { name: 'Sent to maintenance' })).toBeVisible();
});

test('a note naming no known machine keeps the words and asks for the machine', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'op');
  await page.goto('/floor');
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.locator('#speak-said').fill('मशीन बंद है, कूलेंट लीक हो रहा है');
  await sheet.getByRole('button', { name: 'Looks right, use it', exact: true }).click();
  await expect(page.getByText('Could not tell which machine.', { exact: false })).toBeVisible();
});
