import { randomUUID } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import { Pool } from 'pg';
import { SETUP_TEMPLATES, type SetupTemplateStep } from '@uptimo/shared/setup';
import { workbookBytes } from '@uptimo/shared/xlsx';
import { E2E_PASSWORD, WEB_PORT } from './fixtures.js';
import { expect, test } from './test.js';

/**
 * Company setup (S70, ADR 0135; S89, ADR 0361): a company that holds nothing but its admin is set up from the templates.
 * Each list's own template and upload sit under "Load one list at a time"; the progress table counts what landed.
 * Every name, code and number here is invented. Each test makes its own empty company, so the journey never
 * meets rows another spec seeded.
 */
type Cell = string | number;

interface Company {
  slug: string;
  url: string;
}

async function newCompany(): Promise<Company> {
  const connectionString = process.env.E2E_ADMIN_DATABASE_URL;
  const hash = process.env.E2E_PASSWORD_HASH;
  if (!connectionString || !hash) throw new Error('e2e: global setup did not publish the database');
  const slug = `e2e-new-${randomUUID().slice(0, 8)}`;
  const pool = new Pool({ connectionString, max: 1 });
  try {
    const tenant = await pool.query(
      "INSERT INTO tenant (slug, name) VALUES ($1, 'Test Works') RETURNING id",
      [slug],
    );
    const person = await pool.query(
      "INSERT INTO person (tenant_id, name, team, title) VALUES ($1, 'Test Admin', 'maintenance', 'Admin') RETURNING id",
      [tenant.rows[0].id],
    );
    await pool.query(
      "INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, 'setup-admin', $3, 'admin', false)",
      [tenant.rows[0].id, person.rows[0].id, hash],
    );
  } finally {
    await pool.end();
  }
  return { slug, url: `http://${slug}.localhost:${WEB_PORT}` };
}

async function openSetup(page: Page, company: Company): Promise<void> {
  await page.goto(`${company.url}/login`);
  await page.getByLabel('Username', { exact: true }).fill('setup-admin');
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/(floor|desk|analytics\/today)(\/|$|\?)/, { timeout: 15_000 });
  await page.goto(`${company.url}/settings/setup`);
  await expect(page.getByRole('heading', { name: 'Company setup', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Load one list at a time' }).click();
}

/** A list's row on the progress table (S89); its cells are the bar, the count, what is left and Open. */
const progressRow = (page: Page, name: string): Locator =>
  page
    .getByRole('region', { name: 'What is done, what is left', exact: true })
    .getByRole('row', { name: new RegExp(`^${name}\\b`) });
const doneCell = (page: Page, name: string): Locator =>
  progressRow(page, name).getByRole('cell').nth(1);

/** A workbook of the step: the template's own headings for the keys given, then the rows. */
function fileOf(step: SetupTemplateStep, keys: string[], rows: Cell[][]) {
  const headings = keys.map(
    (key) => SETUP_TEMPLATES[step].find((column) => column.key === key)!.header,
  );
  return {
    name: `${step}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(workbookBytes([{ name: 'Sheet1', rows: [headings, ...rows] }])),
  };
}

const card = (page: Page, name: string): Locator => page.getByRole('region', { name, exact: true });

/** Upload a file on its card, read the preview, load it. */
async function loadFile(
  page: Page,
  step: { name: string; file: ReturnType<typeof fileOf>; rows: number; saved?: number },
): Promise<void> {
  const region = card(page, step.name);
  await region.getByLabel(`Upload the ${step.name} file`).setInputFiles(step.file);
  await expect(region.getByText(`${step.file.name}: checked, nothing saved yet`)).toBeVisible();
  const load = step.rows === 1 ? 'Load 1 row' : `Load ${step.rows} rows`;
  await region.getByRole('button', { name: load, exact: true }).click();
  await expect(region.getByText(`Loaded: ${step.rows} new, 0 changed, 0 left out.`)).toBeVisible();
  await expect(region.getByText(`${step.saved ?? step.rows} saved`)).toBeVisible();
}

/** A small invented plant, in the order the lists depend on each other. */
const COMPANY_FILES = [
  {
    name: 'Segments',
    rows: 2,
    file: fileOf(
      'segments',
      ['code', 'name'],
      [
        ['CNC', 'CNC shop'],
        ['UTIL', 'Utilities'],
      ],
    ),
  },
  {
    name: 'Groups',
    rows: 2,
    file: fileOf(
      'groups',
      ['segmentCode', 'code', 'name'],
      [
        ['CNC', 'VC', 'Vertical machines'],
        ['UTIL', 'AIR', 'Compressed air'],
      ],
    ),
  },
  {
    name: 'Machines and utilities',
    rows: 3,
    file: fileOf(
      'machines',
      ['code', 'category', 'segmentCode', 'groupCode', 'cell', 'make', 'year'],
      [
        ['TW-01', 'VMC', 'CNC', 'VC', 'Cell 1', 'Acme Tools', 2021],
        ['TW-02', 'VMC', 'CNC', 'VC', 'Cell 1', 'Acme Tools', 2022],
        ['TW-AC-1', 'Compressor', 'UTIL', 'AIR', 'Air room', 'Acme Air', 2019],
      ],
    ),
  },
  {
    name: 'Shifts',
    rows: 2,
    file: fileOf(
      'shifts',
      ['code', 'name', 'startsAt', 'endsAt'],
      [
        ['1', 'First shift', '07:00', '15:30'],
        ['2', 'Second shift', '15:00', '23:30'],
      ],
    ),
  },
  {
    name: 'People',
    rows: 2,
    saved: 3,
    file: fileOf(
      'people',
      ['name', 'team', 'title', 'defaultShift'],
      [
        ['Test Fitter One', 'maintenance', 'Fitter', '1'],
        ['Test Operator Two', 'production', 'Operator', '2'],
      ],
    ),
  },
  {
    name: 'PM plans',
    rows: 2,
    file: fileOf(
      'pm-plans',
      ['title', 'machineCode', 'category', 'intervalDays'],
      [
        ['Quarterly PM TW-01', 'TW-01', '', 90],
        ['Yearly compressor service', '', 'Compressor', 365],
      ],
    ),
  },
];

test('a new company is set up from the templates and lands with machines, people, shifts and PM plans', async ({
  page,
}) => {
  test.slow();
  const company = await newCompany();
  await openSetup(page, company);
  // The admin who signs in is already a person, so People starts at one.
  await expect(doneCell(page, 'People')).toHaveText('1');
  await expect(doneCell(page, 'Segments')).toHaveText('0');

  for (const step of COMPANY_FILES) await loadFile(page, step);
  await expect(doneCell(page, 'Segments')).toHaveText('2');
  await expect(doneCell(page, 'Machines and utilities')).toHaveText('3');
  await expect(doneCell(page, 'People')).toHaveText('3');
  await expect(doneCell(page, 'Floor words')).toHaveText('0');

  // The same file again changes nothing: there is nothing to load.
  const shifts = card(page, 'Shifts');
  await shifts
    .getByLabel('Upload the Shifts file')
    .setInputFiles(
      fileOf(
        'shifts',
        ['code', 'name', 'startsAt', 'endsAt'],
        [['1', 'First shift', '07:00', '15:30']],
      ),
    );
  await expect(shifts.getByText('Nothing to load')).toBeVisible();
  await expect(shifts.getByRole('button', { name: /^Load / })).toBeDisabled();

  // What was loaded is on the plant's own pages.
  await page.goto(`${company.url}/settings/machines?all=1`);
  await expect(page.getByRole('button', { name: 'Edit TW-AC-1', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit TW-01', exact: true })).toBeVisible();
  await page.goto(`${company.url}/settings/people`);
  await expect(page.getByText('Test Fitter One')).toBeVisible();
  await page.goto(`${company.url}/settings/shifts`);
  await expect(page.getByText('Second shift')).toBeVisible();
  await page.goto(`${company.url}/settings/pm-plans`);
  await expect(page.getByText('Quarterly PM TW-01')).toBeVisible();
  await expect(page.getByText('Yearly compressor service')).toBeVisible();
});

const ownFile = (rows: (string | number)[][]) => ({
  name: 'machines.xlsx',
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer: Buffer.from(workbookBytes([{ name: 'Sheet1', rows }])),
});

test("a company's own file shows what each column is read as, then the usual preview, and nothing is saved before Load (ADR 0342)", async ({
  page,
}) => {
  const company = await newCompany();
  await openSetup(page, company);
  const machines = card(page, 'Machines and utilities');
  await machines.getByLabel('Upload the Machines and utilities file').setInputFiles(
    ownFile([
      ['Sr. No.', 'M/c No.', 'Colour'],
      [1, 'TW-09', 'green'],
      [2, 'TW-10', 'blue'],
    ]),
  );
  const columns = machines.getByRole('region', { name: 'Your columns' });
  await expect(columns).toContainText('machines.xlsx · 2 rows · 3 columns found');
  await expect(columns.getByLabel('What M/c No. is')).toHaveValue('code');
  await expect(columns.getByLabel('What Colour is')).toHaveValue('');
  await expect(columns.getByLabel('What Sr. No. is')).toHaveValue('');
  await expect(doneCell(page, 'Machines and utilities')).toHaveText('0');

  await columns.getByLabel('What Colour is').selectOption('location');
  await columns.getByRole('button', { name: 'Check 2 rows' }).click();
  await expect(machines.getByRole('button', { name: /^Load / })).toBeVisible();
  await expect(doneCell(page, 'Machines and utilities')).toHaveText('0');
});

test('a file without a column that must be filled cannot be checked until one is chosen', async ({
  page,
}) => {
  const company = await newCompany();
  await openSetup(page, company);
  const machines = card(page, 'Machines and utilities');
  await machines.getByLabel('Upload the Machines and utilities file').setInputFiles(
    ownFile([
      ['Colour', 'Remarks'],
      ['green', 'x'],
    ]),
  );
  const columns = machines.getByRole('region', { name: 'Your columns' });
  await expect(columns.getByRole('alert')).toContainText(
    'Choose which column is Machine code. It must be filled.',
  );
  await expect(columns.getByRole('button', { name: 'Check 1 row' })).toBeDisabled();
  await expect(machines.getByRole('button', { name: /^Load / })).toHaveCount(0);

  const download = page.waitForEvent('download');
  await machines.getByRole('button', { name: 'Download template', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('argus-setup-machines.xlsx');
});
