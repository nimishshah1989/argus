import { expect, test } from '@playwright/test';
import { controlOrder, mockDesk, TICKETS } from './desk-mock.js';

/**
 * LOCK.md rule 1 (ticket 88a), redrawn for the v2 Shell (ADR 0055 point 2, ADR 0056, S28/S29 approved 26 Nov): a
 * restyle never moves a control by accident. These lists are the approved order, written out in full; a change that
 * reorders, adds or drops a control, a tab or a heading fails here. No database: the API is answered in the browser.
 */
const RAIL = [
  'a: Today',
  'a: Breakdowns',
  'a: Machines',
  'a: Spares',
  'a: PM',
  'a: Team',
  'a: Reports',
  'a: Desk',
  'button: Fold the men',
  'button: Menu',
];
// The search names what it finds ("Search machines, tickets, people"); the list keeps a control's first twelve letters.
// Bhaven's review row 21: the Guide and Settings sit in the profile menu, named for the person signed in; no bell.
const HEADER = ['button: Search machi', 'button: Asha'];
/** The rail's pin shows only on a wide screen (row 22). */
const phone = (list: string[]) => list.filter((control) => control !== 'button: Fold the men');
/**
 * Bhaven's review rows 73-79: the Desk is the phone app. Its five tabs (Open and Mine with their counts, Team, Report,
 * Live) sit under the page head; the person's own settings are the header's profile menu, plant settings and
 * Analytics the main menu's.
 */
const TABS = ['a: Open, 3', 'a: Mine, 2', 'a: PM', 'a: Team', 'a: Chat', 'a: Actions'];
/** Report and Live left the tabs (Nimish, 1 Jan 2027; ADR 0460): Report a problem heads every Desk page, Team adds Live board. */
const REPORT = ['a: Report a pro'];
const OPEN_BODY = [
  'button: 2Down',
  'button: 1Waiting',
  'button: 1Support',
  'button: 0Running OK',
  'h2: Waiting for ',
  'a: Team now: 1 ',
  'button: Breakdowns (',
  'button: Tasks (0)',
  'button: Work (1)',
  'h2: Breakdowns (',
  'a: CNC-01T-A1S2',
  'button: Start work',
  'a: CNC-02T-A2S3',
  'button: Start work',
  'h2: Waiting (1)',
  'a: GRD-07T-C1S2',
  'button: Resume work',
  'h2: Closed witho',
  'a: CNC-01T-D1Ne',
  'a: Fill report',
];
/** Plant tasks (ADR 0450): New task sits in Open's action slot, and the Work list ends with See all plant tasks. */
const NEW_TASK = ['a: New task'];
const OPEN = [...RAIL, 'h1: Open', ...HEADER, ...NEW_TASK, ...REPORT, ...TABS, ...OPEN_BODY];
/**
 * A wide screen's Open (Nimish, 21 Dec): Breakdowns, Tasks and Work side by side, so no segment buttons, and the Tasks
 * and Work lists follow the Breakdowns column (with its Waiting list) in reading order.
 */
const SEGMENTS = ['button: Breakdowns (', 'button: Tasks (0)', 'button: Work (1)'];
const QUEUES = [
  'h2: Tasks (0)',
  'h2: Work (1)',
  'a: —T-W1S4Work ',
  'button: Start work',
  'a: See all plan',
];
const sideBySide = (list: string[]) => {
  const out = list.filter((control) => !SEGMENTS.includes(control));
  out.splice(out.indexOf('h2: Closed witho'), 0, ...QUEUES);
  return out;
};
/** A wide screen has no header menu button: the sidebar is the menu there (ADR 0234). */
const wide = (list: string[]) => list.filter((control) => control !== 'button: Menu');
const MINE = [
  ...RAIL,
  'h1: My tickets',
  ...HEADER,
  // My requests (leave, later travel and expenses; ADR 0430) is Mine's own key action in the head row.
  'a: My requests',
  ...REPORT,
  ...TABS,
  'a: Download my ',
  'a: Find a fix',
  'h2: In progress',
  'a: DRL-04T-B1S2',
  'button: Machine runn',
  'h2: Waiting',
  'a: GRD-07T-C1S2',
  'button: Resume work',
  'h2: Closed, last',
  'a: T-D1CNC-01Sp',
];
const TEAM = [
  ...RAIL,
  'h1: Team now',
  ...HEADER,
  ...REPORT,
  'a: Live board',
  ...TABS,
  'button: Download tea',
  // ADR 0299: job cards, each job once; the paused job sits under Waiting only.
  'h2: Working now',
  'a: T-B1DRL-04Ra',
  'h2: Waiting',
  'a: T-C1GRD-07Pa',
  'h2: Not started',
  'a: T-A1CNC-01Sp',
  'a: T-A2CNC-02Co',
  'a: T-W1—Fix the',
  'h2: Cancelled, l',
  'h2: Closed, last',
  'a: T-D1CNC-01Sp',
  'h3: Monthly tota',
];
const WORKING = [
  ...RAIL,
  'h1: DRL-04 · T-B',
  ...HEADER,
  'a: Open tickets',
  'h2: Actions',
  'button: Write report',
  'button: Add me as su',
  'button: Pause: waiti',
  'button: Transfer',
  'button: Machine runn',
  'button: Post update',
  'button: Close withou',
  'button: Cancel ticke',
  'a: Send on What',
  'a: Find a fix',
  'h2: Last time on',
  'h2: Facts',
  'h2: Minutes',
  'h2: Photos',
  'button: Take photo',
  'button: Choose from ',
  'h2: Full history',
  'h2: Who worked o',
  'h2: Team chat',
  'button: Open the cha',
];
const CLOSED = [
  ...RAIL,
  'h1: CNC-01 · T-D',
  ...HEADER,
  'a: Open tickets',
  'h3: Breakdown re',
  'button: Fill report',
  'a: Send on What',
  'h2: Facts',
  'h2: Minutes',
  'h2: Photos',
  'button: Take photo',
  'button: Choose from ',
  'h2: Full history',
  'h2: Who worked o',
  'h2: Team chat',
  'button: Open the cha',
];
/** The ticket opened from the Open list on a wide screen: the kit side panel beside the list (ADR 0056 point 4). */
const BESIDE = [
  'button: Back',
  'a: ← Open ticke',
  'h2: CNC-01 · T-A',
  'h2: Actions',
  'button: Start work',
  'button: Cancel ticke',
  'a: Send on What',
  'a: Find a fix',
  'h2: Last time on',
  'h2: Facts',
  'h2: Photos',
  'button: Take photo',
  'button: Choose from ',
  'h2: Full history',
  'h2: Who worked o',
  'h2: Team chat',
  'button: Open the cha',
  'a: Open full pa',
];

const PHONE = { width: 360, height: 740 };
const WIDE = { width: 1440, height: 900 };

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`desk control order, ${scheme}`, () => {
    test.use({ viewport: PHONE, colorScheme: scheme });

    test('phone: Open, Mine, Team and the ticket page keep their order', async ({ page }) => {
      await mockDesk(page);
      const screens: [string, string[]][] = [
        ['/desk', phone(OPEN)],
        ['/desk/mine', phone(MINE)],
        ['/desk/team', phone(TEAM)],
        [`/desk/${TICKETS.working}`, phone(WORKING)],
        [`/desk/${TICKETS.closed}`, phone(CLOSED)],
      ];
      for (const [path, expected] of screens) {
        await page.goto(path);
        await expect(page.getByRole('heading').first()).toBeVisible();
        await expect.poll(() => controlOrder(page), { message: path }).toEqual(expected);
      }
    });

    test.describe('desktop', () => {
      test.use({ viewport: WIDE });

      test('Open with the ticket beside it keeps its order', async ({ page }) => {
        await mockDesk(page);
        await page.goto('/desk');
        await expect(page.getByRole('heading', { name: 'Open', level: 1 })).toBeVisible();
        await expect.poll(() => controlOrder(page)).toEqual(wide(sideBySide(OPEN)));
        await page.getByRole('link', { name: /^CNC-01\s*T-A1/ }).click();
        await expect(page.getByRole('heading', { name: /CNC-01 · T-A1/ })).toBeVisible();
        await expect.poll(() => controlOrder(page)).toEqual(wide([...sideBySide(OPEN), ...BESIDE]));
        // By link, the same ticket is its own page in the Shell.
        await page.goto(`/desk/${TICKETS.working}`);
        await expect.poll(() => controlOrder(page)).toEqual(wide(WORKING));
      });
    });
  });
}

test('a technician session acts as the technician: Mine lists their own job only', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await mockDesk(page, 'technician');
  await page.goto('/desk/mine');
  await expect(page.getByRole('heading', { name: 'My tickets', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /^CNC-02\s*T-F1/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^DRL-04\s*T-B1/ })).toHaveCount(0);
});
