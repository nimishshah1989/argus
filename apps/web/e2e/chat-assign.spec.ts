import { expect, test } from './test.js';
import { apiLogin, raiseTicketViaApi, signIn } from './fixtures.js';

/**
 * A supervisor or above asks someone to take a ticket from its chat (ADR 0162): Meera (admin) names Bina, taps
 * "Assign to Bina", and the chat tells it; Bina still takes the ticket herself. Invented names only.
 */
test('a supervisor assigns the person named in a ticket chat with one tap', async ({ page }) => {
  const token = await apiLogin('asha');
  const ticket = await raiseTicketViaApi(token, null, 'Dust extractor tripping');
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'admin');
  await page.goto(`/desk/${ticket.id}`);
  await page.getByRole('button', { name: 'Open the chat', exact: true }).click();
  await page
    .getByLabel('Message · type @ to mention', { exact: true })
    .fill('@Bina please take this');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'Assign to Bina', exact: true }).click();
  const line = page.locator('.v2-chat-event', { hasText: 'Assigned' });
  await expect(line).toContainText('to Bina');
  await expect(page.getByRole('button', { name: 'Assign to Bina', exact: true })).toHaveCount(0);
  await page.locator('.v2-chat-msgs').screenshot({ path: test.info().outputPath('assign.png') });
});
