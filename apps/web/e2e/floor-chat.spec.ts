import { expect, test } from './test.js';
import { choose } from './choose.js';
import { floorMachine, signIn } from './fixtures.js';

/**
 * Chat on the floor phone (ADR 0163): an operator opens Chat from the floor's tab bar, starts talking about a
 * machine, and turns the message into a stopped-machine ticket with two taps; the ticket's chat opens with the
 * report line. Slot 9 is this spec's own floor machine. Invented names only.
 */
test('an operator raises a ticket from a machine chat message on the floor', async ({
  page,
}, testInfo) => {
  const machine = floorMachine(9, testInfo.project.name);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'op');
  await page.goto('/floor');
  await page.getByRole('navigation', { name: 'Floor' }).getByRole('link', { name: 'Chat' }).click();
  await expect(page).toHaveURL(/\/floor\/chat$/);
  await choose(page.getByLabel('About a machine', { exact: true }), { label: machine.code });
  await page
    .getByLabel('Message · type @ to mention', { exact: true })
    .fill('Coolant leaking under the bed');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'Raise ticket', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('floor-raise-choice.png') });
  await page.getByRole('button', { name: 'Machine has stopped', exact: true }).click();
  await expect(page).toHaveURL(/\/floor\/chat\?chat=/);
  const line = page.locator('.v2-chat-event', { hasText: 'Reported' });
  await expect(line).toContainText('Coolant leaking under the bed');
  await expect(page.locator('.v2-chat-head-acts [data-status="ticket.stopped"]')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('floor-ticket-chat.png') });
});
