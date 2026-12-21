import { expect, test } from './test.js';
import { actionMachines, commandViaApi, getJson } from './fixtures-actions.js';
import { apiLogin, raiseTicketViaApi, signIn } from './fixtures.js';
import { openQueue, queuesSideBySide } from './desk-queue.js';

/**
 * A ticket picked on a desk list (slice 4 D5, ADR 0056 point 4 as changed by ADR 0170) opens as a full page over the
 * list, which stays where it was for Back; on a phone, or by link, it is its own page. Tickets are raised through the
 * API; every name is a fake.
 */
test.describe.configure({ mode: 'serial' });

const problem = 'Two-pane: coolant pump is humming';
const seeded = {} as { id: string; ref: string };
const request = {} as { id: string; ref: string };
const tokens = {} as Record<'op' | 'admin', string>;

test.beforeAll(async () => {
  for (const login of ['op', 'admin'] as const) tokens[login] = await apiLogin(login);
  const created = await raiseTicketViaApi(tokens.op, actionMachines().a.id, problem);
  Object.assign(seeded, created);
  Object.assign(request, await raiseTicketViaApi(tokens.op, null, 'Two-pane: tidy the tool crib'));
});

test.afterAll(async () => {
  const me = await getJson<{ user: { actingPersonId: string } }>(tokens.admin, '/api/v1/auth/me');
  for (const ticket of [seeded, request]) {
    await commandViaApi(tokens.admin, ticket.id, 'cancel', {
      personId: me.user.actingPersonId,
      reason: 'Two-pane spec cleanup',
    });
  }
});

test('a ticket opens as a full page over the list on a wide screen and as its own page on a phone', async ({
  page,
  isMobile,
}) => {
  await signIn(page, 'asha');
  await page.goto('/desk');
  const card = page.getByRole('link', { name: new RegExp(seeded.ref) });
  await expect(card).toBeVisible();

  if (isMobile) {
    await card.click();
    await expect(page).toHaveURL(new RegExp(`/desk/${seeded.id}$`));
    await expect(page.getByRole('heading', { name: seeded.ref })).toBeVisible();
    await expect(page.getByRole('link', { name: new RegExp(seeded.ref) })).toHaveCount(0);
    return;
  }

  const pane = page.getByRole('region', { name: 'Ticket' });
  await expect(pane).toHaveCount(0);
  await card.click();
  await expect(page).toHaveURL(new RegExp(`/desk/${seeded.id}$`));
  await expect(pane.getByRole('heading', { name: seeded.ref })).toBeVisible();
  await expect(page.getByText(problem).first()).toBeVisible();
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('aria-current', 'page');
  // The ticket covers the list (ADR 0170): no half panel beside it, and the list is out of reach until it closes.
  const list = await card.boundingBox();
  const detail = await page.locator('aside.v2-drawer').boundingBox();
  expect(detail!.x).toBeLessThanOrEqual(list!.x);
  expect(detail!.x + detail!.width).toBeGreaterThanOrEqual(list!.x + list!.width);
  await expect(page.locator('main.v2-content')).toHaveAttribute('inert', '');

  await pane.getByRole('link', { name: 'Open tickets' }).click();
  await expect(page).toHaveURL(/\/desk$/);
  await expect(pane).toHaveCount(0);
  await expect(card).not.toHaveAttribute('aria-current', 'page');

  await openQueue(page, /^Work \(\d+\)$/);
  await page.getByRole('link', { name: new RegExp(request.ref) }).click();
  await expect(page).toHaveURL(new RegExp(`/desk/${request.id}$`));
  await expect(pane.getByRole('heading', { name: request.ref })).toBeVisible();
  if (!queuesSideBySide(page))
    await expect(page.getByRole('button', { name: /^Work \(\d+\)$/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
});
