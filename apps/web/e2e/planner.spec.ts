import { randomUUID } from 'node:crypto';
import { choose } from './choose.js';
import type { Page } from '@playwright/test';
import { Pool } from 'pg';
import { E2E_PASSWORD, WEB_PORT } from './fixtures.js';
import { expect, test } from './test.js';

/**
 * The manpower planner (ADR 0100): a head of an empty company saves the shifts, adds a machine position and a
 * maintenance crew, places people, is refused a double booking, undoes, sees the overtime warning, saves and approves
 * a plan. Every name, code and number here is invented; each test makes its own company.
 */
interface Company {
  url: string;
}

async function newCompany(): Promise<Company> {
  const connectionString = process.env.E2E_ADMIN_DATABASE_URL;
  const hash = process.env.E2E_PASSWORD_HASH;
  if (!connectionString || !hash) throw new Error('e2e: global setup did not publish the database');
  const slug = `e2e-plan-${randomUUID().slice(0, 8)}`;
  const pool = new Pool({ connectionString, max: 1 });
  try {
    const t = (
      await pool.query("INSERT INTO tenant (slug, name) VALUES ($1, 'Test Works') RETURNING id", [
        slug,
      ])
    ).rows[0].id as string;
    const head = await pool.query(
      "INSERT INTO person (tenant_id, name, team, title) VALUES ($1, 'Test Head', 'maintenance', 'Head') RETURNING id",
      [t],
    );
    await pool.query(
      "INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, 'plan-head', $3, 'head', false)",
      [t, head.rows[0].id, hash],
    );
    const seg = await pool.query(
      "INSERT INTO segment (tenant_id, code, name) VALUES ($1, 'CNC', 'CNC') RETURNING id",
      [t],
    );
    await pool.query(
      "INSERT INTO machine (tenant_id, code, segment_id, cell, criticality) VALUES ($1, 'TM-01', $2, 'Cell 1', 'B')",
      [t, seg.rows[0].id],
    );
    for (const [name, team] of [
      ['Test Operator One', 'production'],
      ['Test Operator Two', 'production'],
      ['Test Fitter One', 'maintenance'],
    ])
      await pool.query(
        "INSERT INTO person (tenant_id, name, team, cell) VALUES ($1, $2, $3, 'Cell 1')",
        [t, name, team],
      );
  } finally {
    await pool.end();
  }
  return { url: `http://${slug}.localhost:${WEB_PORT}` };
}

async function openPlanner(page: Page, company: Company): Promise<void> {
  await page.goto(`${company.url}/login`);
  await page.getByLabel('Username', { exact: true }).fill('plan-head');
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/(floor|desk|analytics\/today)(\/|$|\?)/, { timeout: 15_000 });
  await page.goto(`${company.url}/analytics/planner`);
  await expect(page.getByRole('heading', { name: 'Manpower planner', exact: true })).toBeVisible();
}

const tab = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Planner pages' }).getByRole('button', { name, exact: true });
const panel = (page: Page, name: string | RegExp) => page.getByRole('region', { name });

async function addPosition(
  page: Page,
  p: { machine?: string; cell?: string; name?: string; team?: string },
): Promise<void> {
  const form = panel(page, 'Add a position');
  if (p.machine) await choose(form.getByLabel('Machine', { exact: true }), { label: p.machine });
  if (p.cell) await form.getByLabel('Cell', { exact: true }).fill(p.cell);
  if (p.name) await form.getByLabel('Position', { exact: true }).fill(p.name);
  if (p.team)
    await form
      .getByRole('group', { name: 'Team', exact: true })
      .getByRole('button', { name: p.team, exact: true })
      .click();
  await form.getByLabel('People needed, shift 1st shift', { exact: true }).fill('1');
  await form.getByRole('button', { name: 'Add position', exact: true }).click();
  await expect(form.getByRole('status')).toHaveText('Saved.');
}

async function placeOn(page: Page, position: string, person: string): Promise<void> {
  const row = page.getByRole('row').filter({ hasText: position });
  await row.getByRole('button', { name: 'Place a person', exact: true }).first().click();
  await choose(row.getByLabel(new RegExp(`^Place a person on ${position}, shift 1$`)), {
    label: `${person} · Cell 1`,
  });
}

test('a head sets the planner up, places people, and the rules hold', async ({ page }) => {
  const company = await newCompany();
  await openPlanner(page, company);

  // Nothing is saved yet: the page says so and opens on Settings with his three shifts offered.
  await expect(page.getByText('No shifts are saved yet.')).toBeVisible();
  await panel(page, 'Shifts').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel(page, 'Shifts').getByRole('status')).toHaveText('Saved.');

  const rules = panel(page, 'Rules');
  await rules.getByLabel('Most overtime hours a week, Maintenance').fill('12');
  await rules.getByLabel(/^Machine segments/).fill('CNC');
  await rules.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(rules.getByRole('status')).toHaveText('Saved.');

  await tab(page, 'Settings').click();
  await expect(panel(page, 'Add a position')).toContainText('1 machines that should be staffed');
  await addPosition(page, { machine: 'TM-01 · Cell 1' });
  await addPosition(page, { cell: 'Maintenance', name: 'Breakdown crew', team: 'Maintenance' });

  await tab(page, 'Board').click();
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await expect(page.getByText('0 / 2 placed')).toBeVisible();
  await placeOn(page, 'TM-01', 'Test Operator One');
  await expect(page.getByText('1 / 2 placed')).toBeVisible();

  // The same person cannot stand on a second position in the shift: the picker does not offer them at all.
  const crew = page.getByRole('row').filter({ hasText: 'Breakdown crew' });
  await crew.getByRole('button', { name: 'Place a person', exact: true }).first().click();
  const picker = crew.getByLabel('Place a person on Breakdown crew, shift 1');
  await expect(picker.getByRole('option', { name: /Test Operator One/ })).toHaveCount(0);
  await choose(picker, { label: 'Test Fitter One · Cell 1' });
  await expect(page.getByText('2 / 2 placed')).toBeVisible();

  // Twelve hours for the fitter: 4 over a day, 24 over six days, against the 12 agreed for maintenance.
  await crew.getByLabel('Shift hours of Test Fitter One').selectOption('12');
  await tab(page, 'Checks').click();
  await expect(panel(page, 'Overtime over the limit')).toContainText('Test Fitter One');
  await expect(panel(page, 'Overtime over the limit')).toContainText('24 against 12');

  // Undo takes the long shift back, and the warning goes with it.
  await page.getByRole('button', { name: 'Undo (3)', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Undo (2)', exact: true })).toBeVisible();
  await expect(panel(page, 'Overtime over the limit')).toHaveCount(0);

  // Approve the board: it shows as approved until something changes.
  await tab(page, 'Plans and rotation').click();
  const save = panel(page, 'Save the board as a plan');
  await save.getByLabel('Name', { exact: true }).fill('Week 1');
  await save.getByRole('button', { name: 'Approve board', exact: true }).click();
  await expect(page.getByText('Approved: Week 1, by Test Head')).toBeVisible();
  await tab(page, 'Board').click();
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await page.getByRole('button', { name: 'Take Test Fitter One off', exact: true }).click();
  await expect(page.getByText('Not approved')).toBeVisible();
});
