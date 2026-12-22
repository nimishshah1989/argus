import type { Page } from '@playwright/test';
import { expect, test } from './test.js';
import { commandViaApi, getJson } from './fixtures-actions.js';
import { apiLogin, raiseTicketViaApi, signIn, ticketView } from './fixtures.js';

/**
 * Bhaven's demo note D4 (ADR 0219): after Asha transfers a job to Bina, only Bina sees Pick up. Asha (the sender) and
 * the admin do not, the server refuses Asha's pick up, and the history says who the job went to.
 */

interface MeReply {
  user: { actingPersonId: string };
}

const pickUp = (page: Page) =>
  ticketView(page).getByRole('button', { name: 'Pick up', exact: true });

test('only the person a job was transferred to can pick it up', async ({ page }) => {
  const [asha, bina, admin] = await Promise.all([
    apiLogin('asha'),
    apiLogin('bina'),
    apiLogin('admin'),
  ]);
  const person = async (token: string) =>
    (await getJson<MeReply>(token, '/api/v1/auth/me')).user.actingPersonId;
  const [ashaId, binaId, adminId] = await Promise.all([person(asha), person(bina), person(admin)]);
  const ticket = await raiseTicketViaApi(asha, null, 'D4: handover test');
  await commandViaApi(asha, ticket.id, 'start', { personId: ashaId });
  await commandViaApi(asha, ticket.id, 'transfer', {
    personId: ashaId,
    toPersonId: binaId,
    note: 'Bina takes it',
  });
  try {
    // The sender: the job shows as transferred, with no Pick up, and the server refuses it too.
    await signIn(page, 'asha');
    await page.goto(`/desk/${ticket.id}`);
    await expect(ticketView(page).getByText('Waiting for pickup')).toBeVisible();
    await expect(pickUp(page)).toHaveCount(0);
    await expect(
      commandViaApi(asha, ticket.id, 'start', { personId: ashaId, pickup: true }),
    ).rejects.toThrow();
    // The history names who it went to.
    await expect(ticketView(page).getByText(/Asha · to Bina/)).toBeVisible();

    // The admin: no Pick up either.
    await signIn(page, 'admin');
    await page.goto(`/desk/${ticket.id}`);
    await expect(ticketView(page).getByText('Waiting for pickup')).toBeVisible();
    await expect(pickUp(page)).toHaveCount(0);

    // The receiver picks it up.
    await signIn(page, 'bina');
    await page.goto(`/desk/${ticket.id}`);
    await pickUp(page).click();
    await expect(ticketView(page).getByText('In progress').first()).toBeVisible();
  } finally {
    await commandViaApi(admin, ticket.id, 'cancel', { personId: adminId, reason: 'D4 cleanup' });
  }
});
