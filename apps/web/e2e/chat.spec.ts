import { randomUUID } from 'node:crypto';
import type { Browser, Page } from '@playwright/test';
import { Pool } from 'pg';
import { E2E_PASSWORD, WEB_PORT } from './fixtures.js';
import { expect, test } from './test.js';

/**
 * Chat (S71, ADR 0126): an admin makes a room and writes in it; a technician in the room sees it unread, opens it and
 * answers; the admin's message turns read and a supervisor who is not in the room never sees it. Every name here is
 * invented; the test makes its own company.
 */
async function newCompany(): Promise<string> {
  const connectionString = process.env.E2E_ADMIN_DATABASE_URL;
  const hash = process.env.E2E_PASSWORD_HASH;
  if (!connectionString || !hash) throw new Error('e2e: global setup did not publish the database');
  const slug = `e2e-chat-${randomUUID().slice(0, 8)}`;
  const pool = new Pool({ connectionString, max: 1 });
  try {
    const t = (
      await pool.query("INSERT INTO tenant (slug, name) VALUES ($1, 'Test Works') RETURNING id", [
        slug,
      ])
    ).rows[0].id as string;
    for (const [name, username, role] of [
      ['Test Admin', 'chat-admin', 'admin'],
      ['Test Fitter', 'chat-tech', 'technician'],
      ['Test Supervisor', 'chat-sup', 'supervisor'],
    ]) {
      const person = await pool.query(
        "INSERT INTO person (tenant_id, name, team) VALUES ($1, $2, 'maintenance') RETURNING id",
        [t, name],
      );
      await pool.query(
        'INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, $3, $4, $5, false)',
        [t, person.rows[0].id, username, hash, role],
      );
    }
  } finally {
    await pool.end();
  }
  return `http://${slug}.localhost:${WEB_PORT}`;
}

async function signIn(browser: Browser, url: string, username: string): Promise<Page> {
  const page = await (
    await browser.newContext({ viewport: { width: 1440, height: 900 } })
  ).newPage();
  await page.goto(`${url}/login`);
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/(floor|desk|analytics\/today)(\/|$|\?)/, { timeout: 15_000 });
  await page.goto(`${url}/chat`);
  await expect(page.getByRole('heading', { name: 'Chat', exact: true }).first()).toBeVisible();
  return page;
}

const chatRow = (page: Page, name: string) => page.locator('.v2-chat-row', { hasText: name });

test('a room: made by an admin, read by its members only, with ticks', async ({ browser }) => {
  const url = await newCompany();
  const admin = await signIn(browser, url, 'chat-admin');
  await admin.getByRole('button', { name: 'New room', exact: true }).click();
  await admin.getByLabel('Room name', { exact: true }).fill('Press shop');
  await admin.getByLabel('Test Fitter', { exact: true }).check();
  await admin.getByRole('button', { name: 'Make room', exact: true }).click();
  const box = admin.getByLabel('Message · type @ to mention', { exact: true });
  await box.fill('Coolant pump noisy on line 2. @Test Fitter can you look?');
  await admin.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(admin.getByText('Sent', { exact: false }).first()).toBeVisible();
  // ADR 0128: the fitter's phone opening Chat marks the message received; the live stream moves the tick at once.
  await expect(admin.locator('.v2-chat-at', { hasText: '@Test Fitter' })).toBeVisible();

  const tech = await signIn(browser, url, 'chat-tech');
  await expect(chatRow(tech, 'Press shop').locator('.v2-chat-count')).toHaveText('1');
  await expect(admin.getByText('Delivered', { exact: false }).first()).toBeVisible({
    timeout: 5_000,
  });
  await chatRow(tech, 'Press shop').click();
  await expect(tech.getByText('Coolant pump noisy on line 2.', { exact: false })).toBeVisible();
  await tech.getByLabel('Message · type @ to mention', { exact: true }).fill('On my way');
  // ADR 0129: the fitter typing shows under the room's name on the admin's screen, carried by the live stream.
  await expect(admin.getByText('Test Fitter is typing…', { exact: true })).toBeVisible({
    timeout: 5_000,
  });
  await tech.getByRole('button', { name: 'Send', exact: true }).click();
  await tech.getByLabel('Photo or file', { exact: true }).setInputFiles({
    name: 'manual.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7 pump manual'),
  });
  await expect(tech.getByRole('button', { name: 'Open manual.pdf', exact: true })).toBeVisible();

  await expect(admin.getByText('Read by all', { exact: false }).first()).toBeVisible({
    timeout: 15_000,
  });
  await expect(admin.locator('.v2-chat-msgs').getByText('On my way', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  const saved = admin.waitForEvent('download');
  await admin.getByRole('button', { name: 'Open manual.pdf', exact: true }).click();
  expect((await saved).suggestedFilename()).toBe('manual.pdf');

  const sup = await signIn(browser, url, 'chat-sup');
  await expect(
    sup.getByText('No chats yet. Start one with New chat.', { exact: true }),
  ).toBeVisible();
  await expect(chatRow(sup, 'Press shop')).toHaveCount(0);
});
