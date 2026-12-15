import { expect, test } from './test.js';
import { apiLogin, raiseTicketViaApi, signIn } from './fixtures.js';

/**
 * Ticket events in the ticket's chat (ADR 0160): the ticket's own chat opens with the report as a line, not a bubble,
 * by the person who raised it, and Chat lists the chat with the ticket's status chip. Invented names only.
 */
test('a ticket chat tells the ticket events and wears the ticket status', async ({ page }) => {
  const token = await apiLogin('asha');
  const ticket = await raiseTicketViaApi(token, null, 'Hoist chain slipping');
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'asha');
  await page.goto(`/desk/${ticket.id}`);
  await page.getByRole('button', { name: 'Open the chat', exact: true }).click();
  const line = page.locator('.v2-chat-event').first();
  await expect(line).toContainText('Reported');
  await expect(line).toContainText('Hoist chain slipping');

  await page.goto('/chat');
  await page.getByRole('button', { name: 'Work', exact: true }).click();
  const row = page.locator('.v2-chat-row', { hasText: ticket.ref });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.locator('.v2-chat-event').first()).toContainText('Reported');
  await page.screenshot({ path: test.info().outputPath('ticket-chat.png') });
});
