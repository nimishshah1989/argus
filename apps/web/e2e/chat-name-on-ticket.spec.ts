import { expect, test } from './test.js';
import { apiLogin, raiseTicketViaApi, signIn } from './fixtures.js';

/**
 * @name on a ticket's chat (ADR 0161): Asha names Bina, who is not in the chat yet; Bina finds the chat under Work and
 * takes the ticket with one tap under the message, and the chat tells "Started". Invented names only.
 */
test('naming someone in a ticket chat lets them take the ticket in one tap', async ({
  browser,
}) => {
  const token = await apiLogin('asha');
  const ticket = await raiseTicketViaApi(token, null, 'Crane limit switch stuck');
  const asha = await browser.newPage();
  await asha.setViewportSize({ width: 1440, height: 900 });
  await signIn(asha, 'asha');
  await asha.goto(`/desk/${ticket.id}`);
  await asha.getByRole('button', { name: 'Open the chat', exact: true }).click();
  await asha
    .getByLabel('Message · type @ to mention', { exact: true })
    .fill('@Bina can you take this');
  await asha.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(asha.locator('.v2-chat-at', { hasText: '@Bina' })).toBeVisible();
  // The writer is not offered the ticket by their own words.
  await expect(asha.getByRole('button', { name: 'Take the ticket', exact: true })).toHaveCount(0);

  const bina = await browser.newPage();
  await bina.setViewportSize({ width: 1440, height: 900 });
  await signIn(bina, 'bina');
  await bina.goto('/chat');
  await bina.getByRole('button', { name: 'Work', exact: true }).click();
  await bina.locator('.v2-chat-row', { hasText: ticket.ref }).click();
  await bina.getByRole('button', { name: 'Take the ticket', exact: true }).click();
  await expect(bina.locator('.v2-chat-event', { hasText: 'Started' })).toBeVisible();
  await expect(bina.getByRole('button', { name: 'Take the ticket', exact: true })).toHaveCount(0);
  await bina.screenshot({ path: test.info().outputPath('named-take.png') });
});
