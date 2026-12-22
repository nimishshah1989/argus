import type { Page } from '@playwright/test';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { expect, test } from './test.js';
import { signIn } from './fixtures.js';
import { FIGURES_READ } from './figures-route.js';
import { choose } from './choose.js';

/**
 * Ticket 87 and 91: the Breakdown Log opens on one page of rows. The figures reply is stubbed with the plant's
 * 1,343-row log; the screen must never paint more than ten rows at once (UX-RULES 14), keep the engine's row numbers
 * and page on from the newest. The expectations are written out here, not taken from the product's own formatters.
 */

const TOTAL = 1343;
const PAGE = 10;
const HEADER = [
  '',
  'Sr No',
  'Ticket No.',
  'Date',
  'Shift',
  'Machine',
  'Problem',
  'Done By',
  'Downtime (Hrs)',
  'Code',
];

/** The log newest first: Sr No 1343 at the head, a dash for every seventh row (no downtime recorded). */
function logRows(): string[][] {
  return Array.from({ length: TOTAL }, (_, at) => {
    const srNo = TOTAL - at;
    return [
      '👁',
      String(srNo),
      `BD-${String(srNo).padStart(4, '0')}`,
      '07-11-2026',
      '2',
      `VC-${(srNo % 40) + 1}`,
      `Problem ${srNo}`,
      'Person 41',
      srNo % 7 === 0 ? '—' : `${srNo % 5}.${(srNo % 9) + 1}`,
      'ATC',
    ];
  });
}

function reply(): FiguresReply {
  const rows = logRows();
  return {
    asOf: '2026-11-11',
    profile: {} as FiguresReply['profile'],
    excludedMachines: 0,
    rows: { machines: 125, moves: 0, tickets: TOTAL, tasks: 0, reports: 0, people: 4 },
    figures: [
      {
        key: 'breakdown-log',
        screen: 'breakdown-log',
        owner: 40,
        status: 'ready',
        value: {
          screen: 'breakdown-log',
          asOf: '2026-11-11',
          pages: [
            {
              page: 'breakdowns',
              title: 'Breakdown Log',
              kpis: [],
              tables: [
                {
                  title: '',
                  header: HEADER,
                  rows,
                  // The engine prints each row's own ticket beside it, in row order.
                  rowTicketIds: rows.map((_, at) => `fake-${at}`),
                  rowCount: TOTAL,
                  truncated: true,
                },
              ],
              charts: [],
            },
          ],
          // Beside the page, as the engine sends it: one entry per row in row order, and the plant's code list.
          extra: {
            rows: rows.map((row) => ({
              supportedBy: '',
              type: '',
              severity: Number(row[8]) > 4 ? 'long' : Number(row[8]) > 1 ? 'watch' : '',
            })),
            codes: [],
          },
        },
        // The engine sorts a figure's drill ids (as text), so by position they are not the rows' own tickets.
        drill: { type: 'ticket', ids: rows.map((_, at) => `fake-${at}`).sort() },
      },
    ],
  };
}

const log = (page: Page) => page.getByRole('region', { name: 'Breakdown log', exact: true });

/** Scrolls the log's own table to its end, as the wheel over the rows does (Bhaven's review row 33: no page buttons). */
const scrollLog = (page: Page) =>
  log(page)
    .locator('.v2-table-scroll')
    .evaluate((box) => {
      box.scrollTop = box.scrollHeight;
    });

test('the Breakdown Log opens on its newest rows of 1,343 and brings older ones in as its table scrolls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // The most table rows that were ever on the page at once, from the first paint on.
  await page.addInitScript(() => {
    const seen = window as unknown as { mostRows: number };
    seen.mostRows = 0;
    new MutationObserver(() => {
      seen.mostRows = Math.max(seen.mostRows, document.querySelectorAll('tbody tr').length);
    }).observe(document, { childList: true, subtree: true });
  });
  await page.route(FIGURES_READ, (route) => route.fulfill({ json: reply() }));
  await signIn(page, 'head');
  await page.goto('/analytics/breakdowns');

  const rows = log(page).locator('tbody tr');
  await expect(rows.nth(PAGE - 1)).toBeVisible();
  await expect(page.getByText(/^1,343 rows · Records to 11-Nov-2026$/)).toBeVisible();
  await expect(log(page).getByText('Rows: 1,343', { exact: true })).toBeVisible();
  await expect(rows.first().getByRole('cell').first()).toHaveText('1343');
  await expect(
    rows
      .nth(PAGE - 1)
      .getByRole('cell')
      .first(),
  ).toHaveText('1334');
  await expect(log(page).getByRole('cell', { name: '—', exact: true }).first()).toBeVisible();
  await expect(log(page).getByRole('button', { name: 'Next', exact: true })).toHaveCount(0);

  // The wheel over the table brings the next entries in under the ones already there; the count stays.
  const before = await rows.count();
  await scrollLog(page);
  await expect.poll(() => rows.count()).toBeGreaterThan(before);
  await expect(log(page).getByText('Rows: 1,343', { exact: true })).toBeVisible();
  await expect(rows.first().getByRole('cell').first()).toHaveText('1343');
  await expect(rows.nth(PAGE).getByRole('cell').first()).toHaveText('1333');

  // A filter starts the list again, and the count of the whole log stays in sight.
  await choose(log(page).getByLabel('Machine', { exact: true }), 'VC-2');
  await expect(page.getByText(/^1,343 rows · Records to 11-Nov-2026$/)).toBeVisible();
  await expect(page.getByText(/The log holds 1,343 entries/)).toBeVisible();
  await expect(log(page).getByText('Rows: 34', { exact: true })).toBeVisible();

  // The log is still asked for a page at a time: the table never held anything like the whole log.
  expect(
    await page.evaluate(() => (window as unknown as { mostRows: number }).mostRows),
  ).toBeLessThan(200);
});

test('a sorted log keeps each ticket link right, puts dashes last and keeps its sort through a filter', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route(FIGURES_READ, (route) => route.fulfill({ json: reply() }));
  await signIn(page, 'head');
  await page.goto('/analytics/breakdowns');

  const rows = log(page).locator('tbody tr');
  const downtime = log(page).getByRole('columnheader', { name: 'Downtime', exact: true });
  const sortButton = downtime.getByRole('button');
  await sortButton.click();
  // The v2 kit's tables sort the biggest first, then the smallest (v1 went smallest first); the dash is last either way.
  await expect(downtime).toHaveAttribute('aria-sort', 'descending');
  await sortButton.click();
  await expect(downtime).toHaveAttribute('aria-sort', 'ascending');
  // The dash means no downtime recorded: it sorts last whichever way, so none is among the first rows.
  await expect(rows.nth(PAGE - 1)).toBeVisible();
  await expect(rows.locator('td:nth-child(8)', { hasText: '—' })).toHaveCount(0);

  // Further down the sorted log each ticket link still opens the ticket of its own row (id is 1343 minus the Sr No).
  await scrollLog(page);
  await expect(rows.nth(PAGE)).toBeVisible();
  await expect(log(page).getByText('Rows: 1,343', { exact: true })).toBeVisible();
  const srNo = Number(await rows.nth(PAGE).getByRole('cell').first().innerText());
  // the row also names its machine, which is a link to the machine page; the ticket link is the one that says "Open the ticket"
  const ticketLink = rows.nth(PAGE).getByRole('link', { name: /Open the ticket/ });
  await expect(ticketLink).toHaveAttribute('href', `/desk/fake-${TOTAL - srNo}`);
  await expect(ticketLink).toHaveAttribute(
    'aria-label',
    `BD-${String(srNo).padStart(4, '0')}: Open the ticket for Sr No ${srNo}`,
  );

  // A filter keeps the sort, and the dashes of the narrowed log are at its end.
  await choose(log(page).getByLabel('Machine', { exact: true }), 'VC-2');
  await expect(downtime).toHaveAttribute('aria-sort', 'ascending');
  await expect(log(page).getByText('Rows: 34', { exact: true })).toBeVisible();
  await expect(rows.first().locator('td:nth-child(8)')).not.toHaveText('—');
  await expect
    .poll(async () => {
      await scrollLog(page);
      return rows.count();
    })
    .toBe(34);
  await expect(rows.last().locator('td:nth-child(8)')).toHaveText('—');
});
