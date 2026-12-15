import { expect, test } from './test.js';
import { MACHINES, signIn } from './fixtures.js';

/**
 * Chat on a machine (ADR 0156): a technician opens the machine's chat on its page and writes; another technician does
 * not get the chat by looking at the page, only by opening it, and then finds it under "Work" in Chat. The fixtures' plant and invented names only.
 */
const MACHINE = MACHINES[0];
if (!MACHINE) throw new Error('the fixtures no longer hold a machine');

test('a machine page carries its chat, and Chat lists it under Work', async ({ browser }) => {
  const first = await browser.newPage();
  await first.setViewportSize({ width: 1440, height: 900 });
  await signIn(first, 'asha');
  await first.goto(`/analytics/machines/${MACHINE.id}`);
  await expect(first.getByText('Talk about this machine', { exact: true })).toBeVisible();
  await first.getByRole('button', { name: 'Open the chat', exact: true }).click();
  const box = first.getByLabel('Message · type @ to mention', { exact: true });
  await box.fill('Coolant pump noisy, checking after lunch');
  await first.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(
    first.locator('.v2-chat-msgs').getByText('Coolant pump noisy, checking after lunch', {
      exact: true,
    }),
  ).toBeVisible();

  const second = await browser.newPage();
  await signIn(second, 'bina');
  await second.goto('/chat');
  await second.getByRole('button', { name: 'Work', exact: true }).click();
  const row = second.locator('.v2-chat-row', { hasText: MACHINE.code });
  await expect(row).toHaveCount(0);
  // Bina has not opened the machine's chat yet: looking at the page is not joining. She opens it, then it is listed.
  await second.goto(`/analytics/machines/${MACHINE.id}`);
  await second.goto('/chat');
  await second.getByRole('button', { name: 'Work', exact: true }).click();
  await expect(second.locator('.v2-chat-row', { hasText: MACHINE.code })).toHaveCount(0);
  await second.goto(`/analytics/machines/${MACHINE.id}`);
  await second.getByRole('button', { name: 'Open the chat', exact: true }).click();
  await expect(
    second.locator('.v2-chat-msgs').getByText('Coolant pump noisy, checking after lunch', {
      exact: true,
    }),
  ).toBeVisible();
  await second.goto('/chat');
  await second.getByRole('button', { name: 'Work', exact: true }).click();
  await expect(second.locator('.v2-chat-row', { hasText: MACHINE.code })).toBeVisible();
});
