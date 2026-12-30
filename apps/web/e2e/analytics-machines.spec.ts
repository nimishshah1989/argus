import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { expect, test } from './test.js';
import { MACHINES, signIn } from './fixtures.js';
import { FIGURES_READ } from './figures-route.js';

/**
 * 39b: the Machines face (the registers and the cell change log are the v2 screens at their v1 addresses). A head opens a register page, the cell change log with its controlled-document export,
 * and one machine page that says "Not available" where the plant never recorded a length or a purchase date.
 * The engine replies are stubbed so the journey proves the screens, not packet 39a's progress.
 */

const FULL = MACHINES[0];
const PARTIAL = MACHINES[1];

if (!FULL || !PARTIAL)
  throw new Error('the fixtures no longer hold the two machines this spec opens');

const AS_OF = '2026-11-17';

const FIGURES: FiguresReply = {
  asOf: AS_OF,
  profile: {} as FiguresReply['profile'],
  excludedMachines: 0,
  rows: { machines: 2, moves: 1, tickets: 0, tasks: 0, reports: 0, people: 0 },
  figures: [
    {
      key: 'registers',
      screen: 'registers',
      owner: 39,
      status: 'ready',
      value: {
        pages: [
          {
            page: 'machines',
            title: 'CNC Machines',
            kpis: [
              { label: 'CNC Machines', value: '126', sub: '15 categories' },
              { label: 'Connected Load', value: '2,812.0 KVA', sub: 'all have power data' },
            ],
            tables: [
              {
                title: 'By Category',
                header: ['Category', 'Machines'],
                rows: [['Turning Center', '38']],
              },
            ],
          },
          {
            page: 'conv',
            title: 'Conventional Machines',
            kpis: [{ label: 'Conventional Machines', value: '19', sub: '6 categories' }],
            tables: [],
          },
        ],
      },
      drill: { type: 'machine', ids: [FULL.id, PARTIAL.id] },
    },
    {
      key: 'cell-change-log',
      screen: 'cell-change-log',
      owner: 39,
      status: 'ready',
      value: {
        moves: [
          {
            id: '10000000-0000-4000-8000-00000000a001',
            machineId: FULL.id,
            date: '2026-08-03',
            fromCell: '4',
            toCell: '2',
            fromLocation: '434',
            toLocation: '841-B',
          },
          // v1's printed-data check kept: a machine that came from nowhere prints dashes; a location that stayed says so.
          {
            id: '10000000-0000-4000-8000-00000000a002',
            machineId: PARTIAL.id,
            date: '2026-07-05',
            fromCell: null,
            toCell: '2',
            fromLocation: null,
            toLocation: 'Bay B',
          },
          {
            id: '10000000-0000-4000-8000-00000000a003',
            machineId: FULL.id,
            date: '2026-06-10',
            fromCell: '2',
            toCell: '6',
            fromLocation: '434',
            toLocation: '434',
          },
        ],
      },
      drill: {
        type: 'move',
        ids: [
          '10000000-0000-4000-8000-00000000a001',
          '10000000-0000-4000-8000-00000000a002',
          '10000000-0000-4000-8000-00000000a003',
        ],
      },
    },
    {
      key: 'machine-page',
      screen: 'machine-page',
      owner: 39,
      status: 'ready',
      value: {
        byMachine: {
          [FULL.id]: {
            machine: {
              code: FULL.code,
              segment: 'CNC',
              category: FULL.category,
              make: 'Cosmos',
              model: 'CVM-800',
              serial: '08 3877',
              controller: 'Mitsubishi M80',
              controllerModel: 'FCA80H-4AV',
              year: 2022,
              purchasedOn: '2022-09-01',
              powerKva: 21,
              location: '486',
              cell: FULL.cell,
              assetCode: '13000081',
              lengthMm: 4000,
              widthMm: 2500,
              conveyor: 'L',
            },
            efficiencyPct: 20,
            breakdowns: {
              count: 27,
              hours: 151.32,
              mttr: 5.6,
              lastOn: '2026-11-07',
              topProblem: { problem: 'Tool declamp problem', count: 18 },
            },
            pm: { visits: 0, hours: 0 },
            completeness: { recorded: 10, of: 10, missing: [] },
          },
          [PARTIAL.id]: {
            machine: {
              code: PARTIAL.code,
              category: PARTIAL.category,
              make: 'Cosmos',
              model: 'CVM-800',
              cell: PARTIAL.cell,
            },
            breakdowns: { count: 0 },
            completeness: {
              recorded: 4,
              of: 10,
              missing: ['lengthMm', 'widthMm', 'purchasedOn'],
            },
          },
        },
        // Uptime keyed by code (30 Dec): the full machine's share, the partial one never measured.
        uptime: {
          from: '2026-01-01',
          to: AS_OF,
          byCode: { [FULL.code]: 97.08, [PARTIAL.code]: null },
        },
      },
      drill: { type: 'machine', ids: [] },
    },
  ],
};

interface StubMove {
  id: string;
  machineId: string;
  date: string;
  fromCell: string;
  toCell: string;
}

/** The stub's one cell move: the row the correction journey acts on. */
function cellLogMove(reply: FiguresReply): StubMove {
  const figure = reply.figures.find((candidate) => candidate.key === 'cell-change-log');
  const value = figure?.value as { moves: StubMove[] } | undefined;
  const move = value?.moves[0];
  if (!move) throw new Error('the figures stub no longer holds a cell move');
  return move;
}

async function stubFigures(page: Page, reply: FiguresReply = FIGURES): Promise<void> {
  await page.route(FIGURES_READ, (route) => route.fulfill({ json: reply }));
}

/** The stubbed PATCH: applies the correction to the stub, so the figures refetch shows the corrected day. */
async function stubCorrection(page: Page, figures: FiguresReply): Promise<void> {
  await page.route('**/api/v1/machines/*/moves/*', async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const body = route.request().postDataJSON() as { effectiveFrom: string };
    const move = cellLogMove(figures);
    move.date = body.effectiveFrom;
    await route.fulfill({
      json: {
        move: {
          id: move.id,
          machineId: move.machineId,
          fromCell: move.fromCell,
          toCell: move.toCell,
          effectiveFrom: move.date,
        },
      },
    });
  });
}

/** The head's correction: the sheet opens prefilled, the PATCH is sent, and the refetched row shows the day. */
async function correctFirstMove(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Correct date', exact: true }).first().click();
  const form = page.getByRole('form', { name: 'Correct the move date', exact: true });
  const date = form.getByLabel('New date', { exact: true });
  await expect(date).toHaveValue('2026-08-03');
  await date.fill('2026-08-04');
  const correcting = page.waitForResponse(
    (reply) =>
      reply.request().method() === 'PATCH' &&
      /\/api\/v1\/machines\/[^/]+\/moves\/[^/]+$/.test(new URL(reply.url()).pathname) &&
      reply.status() === 200,
  );
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await correcting).request().postDataJSON()).toEqual({ effectiveFrom: '2026-08-04' });
  await expect(page.getByText('Move date corrected.', { exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '04-Aug-2026', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '03-Aug-2026', exact: true })).toHaveCount(0);
}

/**
 * A register page drills to the machines behind it from the page's own "See the machines" (v1's page action; no count
 * on the page equals the whole register, so none carries the drill), and each row opens its machine.
 */
async function drillRegister(page: Page, code: string): Promise<void> {
  await expect(page.getByRole('button', { name: /Show the rows behind/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'See the machines', exact: true }).click();
  await expect(page).toHaveURL(/[?&]drawer=figure:registers$/);
  const rows = page.locator('aside.v2-drawer');
  await expect(rows.locator('tbody tr')).toHaveCount(2);
  // a machine in the rows is the way to its page (ADR 0085), and Back returns to the rows
  await expect(rows.getByRole('link', { name: code, exact: true })).toBeVisible();
  await rows.getByRole('link', { name: code, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/analytics/machines/${code}$`));
  await expect(page.getByRole('heading', { level: 1, name: code, exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/[?&]drawer=figure:registers$/);
  await page.goBack();
  await expect(page).not.toHaveURL(/drawer=/);
}

/** What v1 printed for the log, kept: the heading, each machine by its code (the id mapped through the plant's list), a
 * missing cell or location as a dash, a location that stayed as "No change", and the correction on every row for a head. */
async function expectWhatV1Printed(page: Page, second: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Cell change log' })).toBeVisible();
  await expect(page.getByRole('link', { name: second, exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '— → Cell 2', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '— → Bay B', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'No change', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Correct date', exact: true })).toHaveCount(3);
}

test('a head opens a register page, the cell change log and a machine page that is honest about gaps', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const figures = structuredClone(FIGURES);
  await stubCorrection(page, figures);
  await stubFigures(page, figures);
  await signIn(page, 'head');

  // Machines opens on its registers: one page per register, the CNC page first, in the v2 shell at the same address.
  await page.goto('/analytics/machines');
  await expect(page.getByRole('heading', { level: 1, name: 'Machines register' })).toBeVisible();
  // Bhaven's review rows 29 and 37: the register opens on CNC's count, its cards and its list, all in view.
  await expect(page.getByText('CNC: 126 machines', { exact: true })).toBeVisible();
  await expect(page.getByText('2,812.0 KVA', { exact: true })).toBeVisible();
  const registers = page.getByRole('group', { name: 'Registers', exact: true });
  await expect(registers.getByRole('button', { name: 'CNC', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await drillRegister(page, FULL.code);

  // The cell change log has its own page and its controlled-document export.
  await page
    .getByRole('group', { name: 'Screens in Machines', exact: true })
    .getByRole('button', { name: 'Cell moves', exact: true })
    .click();
  await expect(page).toHaveURL(/screen=cell-change-log/);
  await expect(page.getByRole('cell', { name: '03-Aug-2026', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Cell 4 → Cell 2', exact: true })).toBeVisible();
  await expectWhatV1Printed(page, PARTIAL.code);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to CSV', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^cell-change-log-\d{4}-\d{2}-\d{2}\.csv$/);
  const path = await file.path();
  expect(path).toBeTruthy();
  const csv = await readFile(path as string, 'utf8');
  // No number line: this company has typed no number for its machine register (migration 0162).
  expect(csv).not.toContain('DOC. NO.');
  expect(csv).toContain(`${FULL.code},4,2,434,841-B`);

  // A head corrects a move's date from the log.
  await correctFirstMove(page);

  // One machine page: its nameplate and every figure the record holds.
  await page.goto(`/analytics/machines/${FULL.id}`);
  await expect(page.getByRole('heading', { name: FULL.code, exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByText('Cosmos', { exact: true })).toBeVisible();
  await expect(page.getByText('CVM-800', { exact: true })).toBeVisible();
  // Nimish, 30 Dec: Uptime took the floor area's card.
  await expect(page.locator('section[aria-label="Uptime"]')).toContainText('97.1%');
  await expect(page.getByText('4.20 kVA', { exact: true })).toBeVisible();
  // Bhaven's review row 43: no breakdown count tile up top; the count sits in the breakdown summary, last (row 48).
  await expect(page.getByText(/ has had 27 breakdowns, /)).toBeVisible();
  await expect(page.getByText('Tool declamp problem', { exact: true })).toBeVisible();
  await expect(page.getByText('10 of 10 fields', { exact: true })).toBeVisible();

  // A machine with no purchase date or uptime says so, never a fabricated number (floor area left the page, 30 Dec).
  await page.goto(`/analytics/machines/${PARTIAL.id}`);
  await expect(page.getByRole('heading', { name: PARTIAL.code, exact: true })).toBeVisible();
  await expect(page.locator('section[aria-label="Uptime"]')).toContainText('—');
  await expect(
    page.getByText('No purchase date or year is recorded', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Missing: Length, Width, Date of purchase', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Not available', { exact: true }).first()).toBeVisible();
});

test('an operator is refused the machines face', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'op');

  // The server's refusal shows as the refused state: no register or machine content.
  await page.goto('/analytics/machines');
  await expect(page.getByText('Your login cannot open this page', { exact: false })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Registers', exact: true })).toHaveCount(0);
  await expect(page.getByRole('table')).toHaveCount(0);

  // The cell change log is the v2 page at the same URL: the server's refusal shows as the refused state, with no table.
  await page.goto('/analytics/machines?screen=cell-change-log');
  await expect(page.getByText('Your login cannot open this page', { exact: false })).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);

  // Even with the log in hand, an operator gets no correction action: the role gate, not only the refusal.
  await stubFigures(page);
  await page.goto('/analytics/machines?screen=cell-change-log');
  await expect(page.getByRole('cell', { name: '03-Aug-2026', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Correct date', exact: true })).toHaveCount(0);
});

test('the cell change log is live on the real server: a head sees the page at its old address, in the new shell, with no error', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'head');
  await page.goto('/analytics/machines?screen=cell-change-log');
  await expect(page.getByRole('heading', { level: 1, name: 'Cell change log' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Machines', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('[data-state="loading"]')).toHaveCount(0);
});

test('a machine name in the cell change log opens the plant’s own machine page with no drawer, and Back returns', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await stubFigures(page);
  await signIn(page, 'head');
  await page.goto('/analytics/machines?screen=cell-change-log');
  await page.getByRole('link', { name: FULL.code, exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/analytics/machines/${FULL.code}$`));
  const drawer = page.locator('aside.v2-drawer');
  await expect(drawer).toHaveAttribute('inert', '');
  await expect(page.getByRole('heading', { level: 1, name: FULL.code, exact: true })).toBeVisible();
  await expect(page.getByText('We could not find this one', { exact: false })).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/screen=cell-change-log/);
  await expect(page).not.toHaveURL(/drawer=/);
});

test('an old link that asks for a machine in the drawer lands on the machine page', async ({
  page,
}) => {
  await stubFigures(page);
  await signIn(page, 'head');
  await page.goto(`/analytics/machines?screen=cell-change-log&drawer=machine:${FULL.code}`);
  await expect(page).toHaveURL(new RegExp(`/analytics/machines/${FULL.code}$`));
  await expect(page.getByRole('heading', { level: 1, name: FULL.code, exact: true })).toBeVisible();
});

/** The frozen answer key of one figure: the screen is pinned to the engine's own page. */
function keyFigure(name: string, drill: FiguresReply['figures'][number]['drill']) {
  const value = JSON.parse(
    readFileSync(new URL(`../../../fixtures/answer-key/${name}.json`, import.meta.url), 'utf8'),
  ) as unknown;
  return { key: name, screen: name, owner: 39, status: 'ready' as const, value, drill };
}

for (const [screen, heading, control] of [
  ['a8-age', 'Age', /^See the machines$/],
  ['a7-footprint', 'Footprint', /Show the rows behind/],
] as const) {
  test(`${heading} is live at its v1 address: a figure opens the machines behind it, and Back closes them`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const figure = keyFigure(screen, { type: 'machine', ids: [FULL.id, PARTIAL.id] });
    await stubFigures(page, { ...FIGURES, figures: [figure] });
    await signIn(page, 'head');
    await page.goto(`/analytics/machines?screen=${screen}`);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await page.getByRole('button', { name: control }).first().click();
    await expect(page).toHaveURL(new RegExp(`[?&]drawer=figure:${screen}$`));
    await expect(
      page.locator('aside.v2-drawer').getByRole('link', { name: FULL.code, exact: true }),
    ).toBeVisible();
    await page.goBack();
    await expect(page).not.toHaveURL(/drawer=/);
  });
}

// ADR 0060: a card the page's model did not wire still opens something; on Age a band card opens the page's rows.
test('Age: pressing a band card anywhere opens the rows behind the age figure', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const figure = keyFigure('a8-age', { type: 'machine', ids: [FULL.id, PARTIAL.id] });
  await stubFigures(page, { ...FIGURES, figures: [figure] });
  await signIn(page, 'head');
  await page.goto('/analytics/machines?screen=a8-age');
  const band = page.locator('section.v2-kpi[data-stretch="drill"]').first();
  await expect(band.getByRole('button', { name: /show the rows behind/ })).toBeVisible();
  await band.click();
  await expect(page).toHaveURL(/[?&]drawer=figure:a8-age$/);
  await expect(
    page.locator('aside.v2-drawer').getByRole('link', { name: FULL.code, exact: true }),
  ).toBeVisible();
});

test('an old v1 link keeps its rows: ?drill= opens them in the panel, an unknown screen opens the register', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await stubFigures(page, FIGURES);
  await signIn(page, 'head');
  const ids = encodeURIComponent(`machine:${FULL.id},${PARTIAL.id}`);
  await page.goto(`/analytics/machines?drill=${ids}`);
  await expect(page).toHaveURL(/[?&]drawer=figure:registers$/);
  await expect(page).not.toHaveURL(/drill=/);
  const rows = page.locator('aside.v2-drawer');
  await expect(rows.locator('tbody tr')).toHaveCount(2);
  await expect(rows.getByRole('link', { name: FULL.code, exact: true })).toBeVisible();

  await page.goto('/analytics/machines?screen=bogus');
  await expect(page).toHaveURL(/screen=registers/);
  await expect(page.getByRole('heading', { level: 1, name: 'Machines register' })).toBeVisible();
});

test('a figure the engine has not computed says "Not computed yet", not "nothing to show"', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const figures = structuredClone(FIGURES);
  figures.figures = figures.figures.map((figure) =>
    figure.key === 'registers'
      ? { ...figure, status: 'not_computed' as const, value: null }
      : figure,
  );
  await stubFigures(page, figures);
  await signIn(page, 'head');
  await page.goto('/analytics/machines');
  await expect(page.getByText('Not computed yet', { exact: true })).toBeVisible();
  await expect(page.getByText('Nothing to show here yet')).toHaveCount(0);
});

test('a machine name opens that machine’s record, not an empty page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await stubFigures(page);
  await signIn(page, 'head');
  await page.goto('/analytics/machines?screen=cell-change-log');
  await page.getByRole('link', { name: FULL.code, exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/analytics/machines/${FULL.code}$`));
  await expect(page.getByRole('heading', { name: FULL.code, exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByText('Cosmos', { exact: true })).toBeVisible();
  await expect(page.getByText('10 of 10 fields', { exact: true })).toBeVisible();
});
