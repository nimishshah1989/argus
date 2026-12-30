import type { Page } from '@playwright/test';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { expect, test } from './test.js';
import { openProfile } from './profile.js';
import { signIn } from './fixtures.js';
import { openShowDetail } from './show-detail.js';
import { unpackIds } from '@uptimo/shared/figures-parts';
import { FIGURES_READ, LIGHT_READ } from './figures-route.js';

/** A fake id: the figure drills to it and the drill reply names the same machine row. */
const MACHINE_ID = '10000000-0000-4000-8000-000000000001';

/** One ready headline figure (it stays on Today, ADR 0078) that drills to the machine row below. */
const FIGURES_REPLY = {
  asOf: '2026-11-17',
  profile: {},
  rows: { machines: 1, moves: 0, tickets: 0, tasks: 0, reports: 0, people: 0 },
  figures: [
    {
      key: 'dashboard.breakdown-free',
      screen: 'dashboard',
      owner: 38,
      status: 'ready',
      value: { runningClean: 1, inService: 12 },
      drill: { type: 'machine', ids: [MACHINE_ID] },
    },
  ],
};

/** The machine row the figure drilled to, in the engine's plain shape. */
const DRILL_ROW = {
  id: MACHINE_ID,
  code: 'M-1',
  segment: 'CNC',
  category: 'CNC',
  cell: 'Cell 4',
  location: null,
  make: null,
  model: null,
  serial: null,
  controller: null,
  controllerModel: null,
  controllerSerial: null,
  year: null,
  purchasedOn: null,
  powerKw: null,
  capacityKva: null,
  assetCode: null,
  status: 'active',
  criticality: 'A',
  excludedFromProduction: false,
  metadata: {},
};

type Figure = FiguresReply['figures'][number];

/** The unit each Today number prints after its value; the six fleet counts have none. */
const UNIT_AFTER: Record<string, string> = {
  'dashboard.total-downtime-hours': ' hrs',
  'dashboard.pm-hours': ' hrs',
  'dashboard.no-downtime-hours': ' hrs',
  'dashboard.plant-events': ' hrs',
  'dashboard.fleet-availability': '%',
  'dashboard.plant-bd-pct': '%',
  'dashboard.avg-complaints-per-day': ' /day',
  'dashboard.avg-bd-hours-per-day': ' hrs/day',
  'dashboard.avg-bd-hours-per-machine': ' hrs/machine',
};

/**
 * The text a tile prints for a scalar value: a number's exact face, a string as it came, yes/no. Null when the
 * value is not a scalar: a ready null prints "—" and an object renders its own content, both asserted structurally.
 */
const valueText = (figure: Figure): string | null => {
  const value = figure.value;
  if (typeof value === 'number') {
    // Written out here, not taken from the product's formatter: Indian grouping, the engine's own places (an hours
    // figure at least one), and the unit after it, e.g. 1,343 and 2,145.5 hrs and 94.37%.
    const places = Math.min(2, (String(value).split('.')[1] ?? '').length);
    const hours = UNIT_AFTER[figure.key]?.startsWith(' hrs') === true;
    const number = new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: hours ? Math.max(1, places) : places,
      maximumFractionDigits: hours ? Math.max(1, places) : places,
    }).format(value);
    return `${number}${UNIT_AFTER[figure.key] ?? ''}`;
  }
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return null;
};

/** What each Dashboard figure is called on its card (the screen's own labels); a card is a named region. */
const LABEL: Record<string, string> = {
  'dashboard.total-machines': 'Total machines',
  'dashboard.utilities': 'Utilities',
  'dashboard.dg-sets': 'DG sets',
  'dashboard.cnc-machines': 'CNC machines',
  'dashboard.conventional-machines': 'Conventional machines',
  'dashboard.process-machines': 'Process machines',
  'dashboard.total-breakdowns': 'Total breakdowns',
  'dashboard.total-downtime-hours': 'Total downtime',
  'dashboard.pm-hours': 'PM hours',
  'dashboard.no-downtime-hours': 'Breakdown hours with no downtime',
  'dashboard.breakdown-free': 'Breakdown-free machines',
  'dashboard.costliest-problems': 'Problems costing the most downtime',
  'dashboard.bubble-chart': 'Breakdowns against downtime',
  'dashboard.expansion-timeline': 'Machine expansion timeline',
  'dashboard.plant-events': 'Plant events (power and air failures)',
  'dashboard.fleet-availability': 'Fleet availability',
  'dashboard.plant-bd-pct': 'Plant breakdown percent',
  'dashboard.avg-complaints-per-day': 'Average complaints per day',
  'dashboard.avg-bd-hours-per-day': 'Average breakdown hours per day',
  'dashboard.avg-bd-hours-per-machine': 'Average breakdown hours per machine',
};

/** The pages the twenty Dashboard figures show on (ADR 0078): Today keeps the headline, the rest moved. */
// `drill`: Today's drill-down pages (Bhaven's review row 18) read their own keys and draw no card of their own.
type Home = 'today' | 'explorer' | 'registers' | 'problems' | 'drill';
const PATH: Record<Home, string> = {
  today: '/analytics/today',
  explorer: '/analytics/breakdowns?screen=a3-mttr-mtbf',
  // The plant-wide figures moved with the register's breakdown view to Park for later (Bhaven's review row 25).
  registers: '/analytics/machines?screen=registers&show=breakdowns',
  problems: '/analytics/breakdowns?screen=a10-problems',
  drill: '/analytics/today/drill/bdcount',
};

/** The page each Dashboard figure shows on: Breakdown overview on Today, every other group on its question page. */
const HOME: Record<string, Home> = {
  'dashboard.fleet-availability': 'today',
  'dashboard.plant-bd-pct': 'today',
  'dashboard.total-downtime-hours': 'today',
  'dashboard.total-breakdowns': 'today',
  'dashboard.breakdown-free': 'today',
  'dashboard.pm-hours': 'explorer',
  'dashboard.no-downtime-hours': 'today',
  'dashboard.plant-events': 'explorer',
  'dashboard.avg-complaints-per-day': 'today',
  'dashboard.avg-bd-hours-per-day': 'today',
  'dashboard.avg-bd-hours-per-machine': 'today',
  'dashboard.total-machines': 'registers',
  'dashboard.utilities': 'registers',
  'dashboard.dg-sets': 'registers',
  'dashboard.cnc-machines': 'registers',
  'dashboard.conventional-machines': 'registers',
  'dashboard.process-machines': 'registers',
  'dashboard.bubble-chart': 'registers',
  'dashboard.expansion-timeline': 'registers',
  'dashboard.costliest-problems': 'problems',
  'dashboard.drills': 'drill',
  'dashboard.drills-free': 'drill',
};

/** Opens a page that holds Dashboard figures and every fold on it; Today's body is ready with its top cards, the rest with All the numbers. */
async function openHome(page: Page, home: Home): Promise<void> {
  if (home !== 'today') await page.goto(PATH[home]);
  await openShowDetail(
    page,
    home === 'today'
      ? page.getByRole('region', { name: 'Where to act', exact: true })
      : page.locator('details.v2-show-detail > summary', { hasText: 'All the numbers' }).first(),
  );
}

/** The labels every all-zero line names ("All 6 are zero: PM hours, Plant events (…)."). */
async function zeroLabels(page: Page): Promise<Set<string>> {
  const lines = await page.locator('.v2-zero-line').allInnerTexts();
  return new Set(
    lines.flatMap((line) =>
      line
        .slice(line.indexOf(': ') + 2)
        .replace(/\.$/, '')
        .split(', '),
    ),
  );
}

/** One Dashboard figure's card, found by its label. */
const tile = (page: Page, key: string) =>
  page.getByRole('region', { name: LABEL[key], exact: true });

/**
 * The three chart/table payloads are pinned here: the e2e seed holds no history rows, so the live engine answers
 * the bubble and the timeline with a null value and the costliest table with no rows. Everything else stays live.
 */
const OBJECT_VALUES: Record<string, unknown> = {
  'dashboard.bubble-chart': {
    axes: { x: 'BD Hours (machine total)', y: 'Number of Breakdowns' },
    datasets: [
      {
        label: 'Machines',
        data: [{ x: 12, y: 3, r: 16, id: MACHINE_ID, model: 'CNC-1', age: '2 yrs', mttr: 4 }],
      },
    ],
  },
  'dashboard.expansion-timeline': {
    axes: { x: '', y: '', y1: '' },
    labels: [2024, 2025],
    datasets: [
      { label: 'VC', data: [1, 0] },
      { label: 'Cumulative Fleet Size', data: [1, 2] },
    ],
  },
  'dashboard.costliest-problems': {
    rows: [{ problem: 'Spindle alarm', hours: 4.5, share: 75, breakdowns: 3 }],
    totalHours: 6,
  },
};

/** The live figures reply with the three object payloads pinned, so rendering does not depend on the seed. */
async function pinObjectFigures(page: Page): Promise<void> {
  await page.route(FIGURES_READ, async (route) => {
    const response = await route.fetch();
    const reply = (await response.json()) as FiguresReply;
    const figures = reply.figures.map((figure) => {
      const value = OBJECT_VALUES[figure.key];
      return value === undefined
        ? figure
        : { ...figure, status: 'ready' as const, value: value as Figure['value'] };
    });
    await route.fulfill({ response, json: { ...reply, figures } });
  });
}

/**
 * One ready figure's tile: a scalar prints its exact face, a ready null prints "—", a mapped object draws its
 * content, and an object with no renderer says "Only numbers so far". The word "Ready" is never claimed.
 */
async function expectReadyFigure(page: Page, figure: Figure): Promise<void> {
  const found = tile(page, figure.key);
  const value = figure.value;
  if (value === null) {
    await expect(found).toContainText('—');
    return;
  }
  const text = valueText(figure);
  if (text !== null) {
    await expect(found).toContainText(text);
    return;
  }
  switch (figure.key) {
    case 'dashboard.bubble-chart':
    case 'dashboard.expansion-timeline':
      await expect(found.locator('[data-chart-state="ready"]')).toBeVisible();
      return;
    case 'dashboard.breakdown-free': {
      const counts = value as { runningClean: number; inService: number };
      await expect(found).toContainText(`${counts.runningClean} of ${counts.inService}`);
      return;
    }
    case 'dashboard.costliest-problems': {
      const rows = (value as { rows: { problem: string }[] }).rows;
      if (rows[0] !== undefined) await expect(found).toContainText(rows[0].problem);
      return;
    }
    default:
      return;
  }
}

/**
 * The first Dashboard figure the live reply leaves uncomputed: its tile must say so, whatever this packet
 * has computed. Null only when every Dashboard figure is ready.
 */
const firstHeld = (reply: FiguresReply) =>
  reply.figures.find((figure) => figure.screen === 'dashboard' && figure.status !== 'ready');

/**
 * The v2 shell's rail: the floor-word entries are links (ADR 0086) and Today is the page you are on.
 * The Guide and the data checklist are not rail entries: they sit in the header, the Guide as "?", the checklist as its
 * records-to-fix pill. On a phone the rail is behind the Menu button.
 */
async function expectShellMenu(page: Page, wide: boolean) {
  // The page swaps its loading frame for the loaded one when the figures arrive, which closes a menu opened before then:
  // open the menu only once the Dashboard has loaded.
  await expect(
    page.getByRole('heading', { name: 'Breakdown overview', exact: true }),
  ).toBeVisible();
  // The header is on the page, which a phone's open menu makes inert: read it first.
  // Bhaven's review rows 21 and 26: no "?" and no records-to-fix pill in the header; the Guide is in the profile menu.
  const header = page.locator('header.v2-header');
  await expect(header.getByRole('link', { name: 'Guide', exact: true })).toHaveCount(0);
  await expect(header.locator('a[href="/analytics/today/checklist"]')).toHaveCount(0);
  await expect(header.locator('.v2-profile-btn')).toBeVisible();
  if (!wide) await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const rail = page.locator('nav.v2-rail');
  // ADR 0234: the sidebar lists Spares under Machines, on every width.
  for (const name of ['Today', 'Breakdowns', 'Machines', 'Spares', 'PM', 'Team', 'Reports'])
    await expect(rail.getByRole('link', { name, exact: true })).toBeVisible();
  await expect(rail.getByRole('link', { name: 'Guide', exact: true })).toHaveCount(0);
  await expect(rail.getByRole('link', { name: 'Today', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  return rail;
}

test('a head opens the analytics face, its Guide, and edits the plant profile', async ({
  page,
}, testInfo) => {
  const wide = testInfo.project.name === 'chromium';
  if (wide) await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'head');

  // Packet 38.3: the head's home is Today, and the desk still offers the face on its own menu.
  await expect(page).toHaveURL(/\/analytics\/today$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Dashboard', exact: true }),
  ).toBeVisible();
  await page.goto('/desk');
  // The Desk is the phone app (Bhaven's review row 73): the face is the main menu's Today, not a Desk link.
  if (wide) await expect(page.getByRole('link', { name: 'Today', exact: true })).toBeVisible();

  const response = page.waitForResponse(
    (reply) => LIGHT_READ(reply.url()) && reply.status() === 200,
  );
  await page.goto('/analytics');
  await expect(page).toHaveURL(/\/analytics\/today$/);
  const reply = unpackIds((await (await response).json()) as FiguresReply);

  // The honest state: a held figure claims no value it does not have (only the headline stays on Today, ADR 0078).
  const held = firstHeld(reply);
  if (held && HOME[held.key] === 'today')
    await expect(tile(page, held.key)).toContainText('Not computed yet');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Dashboard', exact: true }),
  ).toBeVisible();

  // The rail comes last: on a phone its open menu makes the page inert.
  await expectShellMenu(page, wide);

  // The Guide (the header's "?") lists the screens and figures with their labels. A phone closes its menu first.
  if (!wide) await page.keyboard.press('Escape');
  await (await openProfile(page)).getByRole('link', { name: 'Guide', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Guide', exact: true })).toBeVisible();
  await expect(page.getByText('Total machines', { exact: true }).first()).toBeVisible();

  // Settings → the analytics profile: one number saves on the real route and survives a reload.
  await page.goto('/settings/analytics-profile');
  await expect(
    page.getByRole('heading', { name: 'Figures and targets', exact: true }),
  ).toBeVisible();
  // One row, so there is nothing to add: the screen ships no Add button and no add sheet.
  await expect(page.getByRole('button', { name: 'Add', exact: true })).toHaveCount(0);
  await page
    .getByRole('button', { name: /^Edit / })
    .first()
    .click();
  const form = page.getByRole('form', { name: /^Edit / });
  await form.getByLabel('Production hours per day', { exact: true }).fill('21');
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form).toBeHidden();

  await page.reload();
  await page
    .getByRole('button', { name: /^Edit / })
    .first()
    .click();
  await expect(
    page
      .getByRole('form', { name: /^Edit / })
      .getByLabel('Production hours per day', { exact: true }),
  ).toHaveValue('21');
});

/**
 * The data checklist has its own route, opened from the header's records-to-fix pill (ADR 0072 decision 5): the v2
 * screen on the live figures (DC-2, ticket 578), v1's tile gone. The pill counts the engine's open items, or names the
 * checklist plainly when there are none; the page counts every open item and opens the tickets behind the gaps.
 */
function checklistPill(reply: FiguresReply): string {
  const figure = reply.figures.find((f) => f.key === 'data-checklist');
  // Counts as the header's `itemsOf` does: an item without its group, key and plain words is not an open item.
  const items =
    figure?.status === 'ready' && typeof figure.value === 'object' && figure.value !== null
      ? (figure.value as { items: Record<string, unknown>[] }).items
      : [];
  const open = items.filter(
    (i) =>
      typeof i === 'object' &&
      i !== null &&
      [i.group, i.key, i.plain].every((x) => typeof x === 'string'),
  ).length;
  return open === 0 ? 'Data checklist' : `${open} ${open === 1 ? 'record' : 'records'} to fix`;
}

async function expectChecklist(page: Page, reply: FiguresReply) {
  // Bhaven's review row 26: the records to fix are not in the header. Settings lists them under Records and system
  // since Park for later left the menu (ADR 0320).
  await expect(
    page.locator('header.v2-header').getByRole('link', { name: checklistPill(reply), exact: true }),
  ).toHaveCount(0);
  await page.goto('/settings');
  await page
    .getByRole('navigation', { name: 'Settings', exact: true })
    .getByRole('link', { name: 'Data checklist', exact: true })
    .click();
  await expect(page).toHaveURL(/\/analytics\/today\/checklist$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Data checklist', exact: true }),
  ).toBeVisible();
  await expect(page.locator('[data-figure="data-checklist"]')).toHaveCount(0);
  await expect(page.getByText('Not computed yet')).toHaveCount(0);
  const checklist = reply.figures.find((figure) => figure.key === 'data-checklist');
  const items =
    checklist !== undefined && typeof checklist.value === 'object' && checklist.value !== null
      ? (checklist.value as { items: { plain: string }[] }).items
      : [];
  // Four zero tiles fold into one line saying so (sweep 706, TileSet); the card itself before that.
  await expect(
    page.locator('.v2-kpi, .v2-zero-line').filter({ hasText: 'Records to fix' }),
  ).toContainText(items.length === 0 ? /0|zero/ : items.length.toLocaleString('en-IN'));
  if (checklist !== undefined && checklist.drill.ids.length > 0) {
    await page
      .getByRole('button', { name: 'Show the rows behind Data checklist', exact: true })
      .click();
    await expect(page).toHaveURL(/[?&]drawer=figure:data-checklist/);
    await expect(
      page
        .locator('aside.v2-drawer')
        .getByText(`${checklist.drill.ids.length} tickets counted`, { exact: true }),
    ).toBeVisible();
  }
}

/**
 * Packet 38.3's journey, on the v2 Dashboard: a head signs in on Today, sees the values the live API returns, opens one
 * figure's rows, sees a held figure stay honest, and opens the v2 data checklist and the tickets behind its gaps.
 */
/** The card itself opens its drill-down page (Bhaven's review row 18), and Back returns to Today. */
async function expectDrillPage(page: Page, key: string): Promise<void> {
  await tile(page, key)
    .getByRole('link', { name: /Open the drill-down/ })
    .click();
  await expect(page).toHaveURL(/\/analytics\/today\/drill\/[a-z]+$/);
  await expect(page.getByRole('link', { name: 'Back to Today', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/analytics\/today$/);
}

test('a head lands on Today with the live figures, a drill and the data checklist', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await pinObjectFigures(page);
  const response = page.waitForResponse(
    (reply) => LIGHT_READ(reply.url()) && reply.status() === 200,
  );
  await signIn(page, 'head');
  await expect(page).toHaveURL(/\/analytics\/today$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Dashboard', exact: true }),
  ).toBeVisible();
  const reply = unpackIds((await (await response).json()) as FiguresReply);

  // Every Dashboard figure the live API returns has a card, on its page (ADR 0078: Today keeps the headline, the rest
  // moved to their question pages). A scalar prints the exact value the API returned; a ready null prints "—"; an
  // object draws its mapped content (the two charts, the breakdown-free sentence, the costliest table) and never
  // claims the word "Ready".
  const dashboard = reply.figures.filter((figure) => figure.screen === 'dashboard');
  const ready = dashboard.filter((figure) => figure.status === 'ready');
  expect(ready.length).toBeGreaterThan(0);
  expect(dashboard.every((figure) => HOME[figure.key] !== undefined)).toBe(true);

  // Today first: the headline figures, and none of the ones that moved.
  await openHome(page, 'today');
  const moved = dashboard.filter((figure) => !['today', 'drill'].includes(HOME[figure.key]!));
  for (const figure of moved) await expect(tile(page, figure.key)).toHaveCount(0);

  // Bhaven's review rows 13 and 14: the machines down are one line under the search; the inbox is in the Action Center.
  await expect(page.locator('.today-down')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What needs you now' })).toHaveCount(0);

  // One headline figure opens the rows behind it, in the drawer: the URL names it and Back closes it.
  const drilled = ready.find(
    (figure) => figure.drill.ids.length > 0 && HOME[figure.key] === 'today',
  );
  expect(drilled).toBeTruthy();
  await tile(page, drilled!.key)
    .getByRole('button', { name: /Show the rows behind/ })
    .click();
  await expect(page).toHaveURL(/[?&]drawer=figure:/);
  const rows = page.locator('aside.v2-drawer');
  // Exactly the rows the figure counted: the drawer's own count line names how many, by the kind of row.
  const kind = { machine: 'machines', ticket: 'tickets', move: 'cell moves' }[drilled!.drill.type];
  await expect(
    rows.getByText(`${drilled!.drill.ids.length} ${kind} counted`, { exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).not.toHaveURL(/drawer=/);
  await expectDrillPage(page, drilled!.key);
  await expectChecklist(page, reply);

  // Then each page in turn, every figure it holds. A held figure never invents a number.
  const held = firstHeld(reply);
  for (const home of ['today', 'explorer', 'registers', 'problems'] as const) {
    if (home === 'today') await page.goto(PATH.today);
    await openHome(page, home);
    // A group whose figures are all 0 is one line naming each, not cards (ADR 0036 R10).
    const zero = await zeroLabels(page);
    const onZeroLine = (figure: Figure) => figure.value === 0 && zero.has(LABEL[figure.key] ?? '');
    const here = dashboard.filter((figure) => HOME[figure.key] === home);
    for (const figure of here)
      if (!onZeroLine(figure)) await expect(tile(page, figure.key)).toBeVisible();
    for (const figure of here)
      if (figure.status === 'ready' && !onZeroLine(figure)) await expectReadyFigure(page, figure);
    if (held && HOME[held.key] === home)
      await expect(tile(page, held.key)).toContainText('Not computed yet');
    await expect(page.getByText('Ready', { exact: true })).toHaveCount(0);
  }
});

/**
 * The honesty gate on the machines-down line (Bhaven's review row 14): a head lands straight on Today, so a slow
 * `/state` must not read as an all-clear. The reply is held for a moment to catch the page before its data lands. The
 * page waits for it whole, so it is the loading state, never a quiet "No machine is down right now."
 */
test('the machines-down line says it is loading until /state arrives, never a false all-clear', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/api/v1/state', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.continue();
  });
  await signIn(page, 'head');

  await expect(page.getByText('Loading…', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('No machine is down right now.', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/machines? down now:/)).toHaveCount(0);

  // Once /state lands, the page says what it knows: the machines down, or the plain all-clear.
  await expect(page.locator('.today-down')).toBeVisible({ timeout: 15_000 });
});

test('a ready figure opens the rows behind it', async ({ page }, testInfo) => {
  if (testInfo.project.name === 'chromium')
    await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'head');

  // Stub the two engine replies: one ready dashboard figure that drills to one machine row.
  await page.route(FIGURES_READ, (route) => route.fulfill({ json: FIGURES_REPLY }));
  await page.route('**/api/v1/analytics/drill?*', (route) =>
    route.fulfill({ json: { type: 'machine', rows: [DRILL_ROW] } }),
  );

  await page.goto('/analytics/today');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Dashboard', exact: true }),
  ).toBeVisible();
  await openShowDetail(page);

  // A ready headline figure prints its value and offers the rows it came from.
  await expect(tile(page, 'dashboard.breakdown-free')).toContainText('Breakdown-free machines');
  await expect(tile(page, 'dashboard.breakdown-free')).toContainText('1 of 12');
  await tile(page, 'dashboard.breakdown-free')
    .getByRole('button', { name: /Show the rows behind Breakdown-free machines/ })
    .click();

  // The rows open in the drawer: the machine the figure counted, by its code.
  await expect(page).toHaveURL(/[?&]drawer=figure:dashboard\.breakdown-free/);
  const rows = page.locator('aside.v2-drawer');
  await expect(rows.getByRole('link', { name: 'M-1', exact: true })).toBeVisible();
  await expect(rows.getByText('1 machines counted', { exact: true })).toBeVisible();
  await expect(rows.getByText(/Cell 4/).first()).toBeVisible();
});

test('an operator lands on My complaints and has no analytics entry', async ({
  page,
}, testInfo) => {
  if (testInfo.project.name === 'chromium')
    await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'op');

  // Row 38: the operator's home is unchanged — My complaints, not the face.
  await expect(page).toHaveURL(/\/floor\/mine$/);
  await expect(page.getByRole('heading', { name: 'My complaints', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Analytics', exact: true })).toHaveCount(0);

  await page.goto('/settings/analytics-profile');
  await expect(
    page.getByRole('heading', { name: 'No settings access', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^Edit / })).toHaveCount(0);
});
