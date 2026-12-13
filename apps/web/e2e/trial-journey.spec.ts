import { randomInt, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import type { Browser, Page } from '@playwright/test';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { expect, test } from './test.js';
import { getJson } from './fixtures-actions.js';
import {
  SEGMENT,
  TENANT,
  TENANT_WEB_URL,
  apiFetch,
  apiLogin,
  signIn,
  ticketView,
} from './fixtures.js';

/**
 * The factory-trial journey, in one test and through the screens only: an operator reports a stopped machine on the
 * floor phone, a technician starts it, marks it running and closes it with a coded report at the desk, the operator
 * says it is fixed, and the head then finds that same breakdown in the Breakdown Log and in the Dashboard's total.
 *
 * Every other spec stops at one face, and every analytics spec reads stubbed or seeded figures, so nothing proved a
 * breakdown raised in the app reaches the figures (ADR 0068: every figure counts the app's own breakdowns). The
 * figures are a kept run that a warm job refreshes after a write (served.ts, ticket 606), so the head's side polls
 * the real server instead of expecting the first read to be fresh: what is asserted is that it arrives, within
 * the minute the handoff promised.
 */

interface TicketDetail {
  ticket: { id: string; ref: string; status: string };
}

/** A machine of its own per attempt, so a retry never lands on the earlier attempt's open ticket. */
async function freshMachine(): Promise<{ id: string; code: string; digits: string }> {
  const digits = String(randomInt(10_000, 99_999));
  const machine = { id: randomUUID(), code: `TJ-${digits}`, digits };
  const pool = new Pool({ connectionString: process.env.E2E_ADMIN_DATABASE_URL, max: 1 });
  try {
    await pool.query(
      'INSERT INTO machine (id, tenant_id, code, segment_id, category, cell) VALUES ($1, $2, $3, $4, $5, $6)',
      [machine.id, TENANT.id, machine.code, SEGMENT.id, 'VMC', 'Cell-6'],
    );
  } finally {
    await pool.end();
  }
  return machine;
}

async function withPage<T>(
  browser: Browser,
  username: string,
  body: (page: Page) => Promise<T>,
): Promise<T> {
  const context = await browser.newContext({ baseURL: TENANT_WEB_URL });
  try {
    const page = await context.newPage();
    await signIn(page, username);
    return await body(page);
  } finally {
    await context.close();
  }
}

const header = (page: Page, label: string) =>
  page.locator('header').getByText(label, { exact: true });

/** Operator: floor → find the machine → Stopped → a problem chip → Send; returns the number the floor shows. */
async function reportOnTheFloor(page: Page, machine: { code: string; digits: string }) {
  await page.goto('/floor');
  await expect(page.getByRole('heading', { name: 'Which machine?' })).toBeVisible();
  await page.getByLabel('Find a machine').fill(machine.digits);
  await page.getByRole('button', { name: new RegExp(`^${machine.code}\\b`) }).click();
  await page.getByRole('button', { name: /^Machine has stopped/ }).click();
  await page.getByRole('button', { name: 'Spindle alarm', exact: true }).click();
  await page.getByRole('button', { name: 'Send: machine has stopped', exact: true }).click();
  const shown = page.getByText(/^Ticket number BD-\d{4,}$/);
  await expect(shown).toBeVisible();
  return ((await shown.textContent()) ?? '').replace('Ticket number ', '').trim();
}

/** Technician: the desk's Open list → the ticket → Start → running again → Write report and close. */
async function fixAtTheDesk(page: Page, ref: string) {
  await page.goto('/desk');
  await page.getByRole('link', { name: new RegExp(ref) }).click();
  await expect(page.getByRole('heading', { name: ref })).toBeVisible();
  await expect(header(page, 'Booked')).toBeVisible();
  await ticketView(page).getByRole('button', { name: 'Start work', exact: true }).click();
  await expect(header(page, 'In progress')).toBeVisible();
  await ticketView(page)
    .getByRole('button', { name: 'Machine running again', exact: true })
    .click();
  await expect(page.getByText('Machine running since')).toBeVisible();
  await ticketView(page)
    .getByRole('button', { name: 'Write report and close', exact: true })
    .click();
  await ticketView(page)
    .getByRole('button', { name: 'Continue to report form', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Breakdown report' })).toBeVisible();
  await page.getByLabel('Breakdown Category').selectOption({ index: 1 });
  await page.getByLabel('Maintenance Code').selectOption({ index: 1 });
  await ticketView(page).getByRole('button', { name: 'Close with report', exact: true }).click();
  await expect(header(page, 'Closed')).toBeVisible();
}

/** Operator: My complaints → "Is it fixed?" → Yes. */
async function signOffOnTheFloor(page: Page, ref: string) {
  await page.goto('/floor/mine');
  await expect(page.getByRole('heading', { name: 'My complaints' })).toBeVisible();
  const card = page.getByRole('listitem').filter({ hasText: ref });
  await card.getByRole('button', { name: 'Yes, it is fixed' }).click();
  await expect(card.getByText(/Thank you\. You said it is fixed at/)).toBeVisible();
}

const figureOf = (reply: FiguresReply, key: string) => reply.figures.find((f) => f.key === key);

async function readFigures(token: string): Promise<FiguresReply> {
  const res = await apiFetch('/api/v1/analytics/figures', {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`figures ${res.status}: ${await res.text()}`);
  return (await res.json()) as FiguresReply;
}

const totalOf = (reply: FiguresReply): number => {
  const value = figureOf(reply, 'dashboard.total-breakdowns')?.value;
  return typeof value === 'number' ? value : 0;
};

/** The id behind the number the floor showed, read the way the desk reads its open list. */
async function openTicketId(token: string, ref: string): Promise<string> {
  const state = await getJson<{ open: { id: string; ref: string }[] }>(token, '/api/v1/state');
  const id = state.open.find((t) => t.ref === ref)?.id;
  if (!id) throw new Error(`${ref} is not on the desk's open list`);
  return id;
}

/** Closed, and its breakdown report prints: the trial's paper trail is this PDF. */
async function expectClosedWithPdf(token: string, ticketId: string): Promise<void> {
  const detail = await getJson<TicketDetail>(token, `/api/v1/tickets/${ticketId}`);
  expect(detail.ticket.status).toBe('closed');
  const pdf = await apiFetch(`/api/v1/tickets/${ticketId}/pdf`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(pdf.status).toBe(200);
  expect(pdf.headers.get('content-type')).toContain('application/pdf');
  expect(await (await pdf.blob()).slice(0, 5).text()).toBe('%PDF-');
}

/** The kept run catches up through the warm job; the breakdown must be in the log, in the total's rows and its count. */
async function expectCounted(token: string, ticketId: string, total: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const reply = await readFigures(token);
        return {
          inLog: (figureOf(reply, 'breakdown-log')?.drill.ids ?? []).includes(ticketId),
          inTotal: (figureOf(reply, 'dashboard.total-breakdowns')?.drill.ids ?? []).includes(
            ticketId,
          ),
          total: totalOf(reply),
        };
      },
      { timeout: 60_000, intervals: [1_000, 2_000, 5_000] },
    )
    .toEqual({ inLog: true, inTotal: true, total });
}

/** Head: the Breakdown Log links the ticket's row, and the Dashboard card shows the new total. */
async function expectOnTheHeadScreens(page: Page, ticketId: string, total: number) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/analytics/breakdowns');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Breakdown log', exact: true }),
  ).toBeVisible();
  await expect(page.locator(`a[href="/desk/${encodeURIComponent(ticketId)}"]`)).toBeVisible();
  await page.goto('/analytics/today');
  await expect(
    page.getByRole('region', { name: 'Total breakdowns', exact: true }).first(),
  ).toContainText(String(total));
}

test('a breakdown reported on the floor and closed at the desk reaches the Breakdown Log and the Dashboard total', async ({
  browser,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== 'chromium',
    'one journey; each face runs per device elsewhere',
  );
  test.setTimeout(180_000);
  const machine = await freshMachine();
  const head = await apiLogin('head');
  const technician = await apiLogin('asha');
  // Read first, so the plant has a kept run: the close then travels the warm job (served.ts), as in a plant that
  // is read all day, instead of riding a cold first compute.
  const total = totalOf(await readFigures(head)) + 1;

  const ref = await test.step('the operator reports the machine stopped on the floor', () =>
    withPage(browser, 'op', (page) => reportOnTheFloor(page, machine)));
  const ticketId = await openTicketId(technician, ref);
  await test.step('the technician starts, restores and closes it with a coded report', () =>
    withPage(browser, 'asha', (page) => fixAtTheDesk(page, ref)));
  await test.step('the operator says it is fixed', () =>
    withPage(browser, 'op', (page) => signOffOnTheFloor(page, ref)));
  await expectClosedWithPdf(technician, ticketId);
  await test.step('the figures count it within a minute', () =>
    expectCounted(head, ticketId, total));
  await test.step('the head sees it on the Breakdown Log and in the Dashboard total', () =>
    withPage(browser, 'head', (page) => expectOnTheHeadScreens(page, ticketId, total)));
});
