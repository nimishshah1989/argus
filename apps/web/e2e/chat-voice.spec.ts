import { expect, test } from './test.js';
import { choose } from './choose.js';
import { floorMachine, signIn } from './fixtures.js';

/**
 * Voice in chat (ADR 0164): the mic under the message box opens the same "Speak to fill" sheet as the floor
 * report; what the person approves lands in the box in their own words, ready to send. Typed into the sheet here
 * (no microphone in CI). Slot 9 is shared with floor-chat.spec, so nothing is sent: a second message there
 * would give that spec two "Raise ticket" buttons.
 */
test('the chat mic puts the spoken words in the message box', async ({ page }, testInfo) => {
  const machine = floorMachine(9, testInfo.project.name);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'op');
  await page.goto('/floor/chat');
  await choose(page.getByLabel('About a machine', { exact: true }), { label: machine.code });
  const box = page.getByLabel('Message · type @ to mention', { exact: true });
  await box.fill('Spindle');
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.locator('#speak-said').fill('મશીન બંધ છે');
  await page.screenshot({ path: testInfo.outputPath('chat-voice-sheet.png') });
  await sheet.getByRole('button', { name: 'Looks right, use it', exact: true }).click();
  await expect(box).toHaveValue('Spindle મશીન બંધ છે');
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
});
