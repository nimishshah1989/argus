import type { FiguresReply } from '@uptimo/shared/analytics';
import { expect, test } from './test.js';
import { signIn } from './fixtures.js';
import { FIGURES_READ } from './figures-route.js';

/**
 * Bhaven's review row 72 (ADR 0218): Specialization's "By Fault Code" form draws the engine's code table, as the old
 * page's pill did. The figures reply is stubbed (the established seam, as analytics-manpower.spec.ts).
 */

type Figure = FiguresReply['figures'][number];
const AS_OF = '2026-11-11';

const MANPOWER = {
  title: 'Manpower Table',
  header: [
    'Name',
    'Type',
    '# BD (Done By)',
    'BD Hours (Done)',
    'Avg MTTR',
    '# BD (Supported)',
    'Hours (Supported)',
    'Total Involvement',
    '% of Total',
  ],
  rows: [
    ['Person 11', 'Team', '12', '24.00', '2.00', '0', '0.00', '12', '60.00%'],
    ['Person 79', 'Team', '8', '16.00', '2.00', '0', '0.00', '8', '40.00%'],
  ],
  rowCount: 2,
};

function a4(): Figure {
  return {
    key: 'a4-manpower',
    screen: 'a4-manpower',
    owner: 41,
    status: 'ready',
    value: {
      screen: 'a4-manpower',
      asOf: AS_OF,
      pages: [
        {
          page: 'a4',
          title: 'Manpower Efficiency',
          kpis: [
            { label: 'Total Breakdowns', value: '20', sub: 'PM excluded' },
            { label: 'Total BD Hours', value: '40.0', sub: 'across all team' },
            { label: 'Team Members Tracked', value: '2', sub: 'incl. vendors' },
          ],
          tables: [
            MANPOWER,
            {
              title: 'Specialization',
              header: ['Name', 'Turning Cen…', 'Vertical Ma…'],
              rows: [
                ['Person 11', '7', '5'],
                ['Person 79', '3', '5'],
              ],
              rowCount: 2,
            },
            {
              title: 'Specialization — By Fault Code',
              header: ['Name', 'ELEC', 'MECH', 'NO DT'],
              rows: [
                ['Person 11', '9', '2', '1'],
                ['Person 79', '—', '8', '—'],
              ],
              rowCount: 2,
            },
          ],
          charts: [],
        },
      ],
    },
    drill: { type: 'ticket', ids: [] },
  } as unknown as Figure;
}

test('Manpower: By Fault Code shows each person’s breakdowns by fault code', async ({ page }) => {
  const reply = {
    asOf: AS_OF,
    profile: {},
    excludedMachines: 0,
    rows: { machines: 0, moves: 0, tickets: 0, tasks: 0, reports: 0, people: 2 },
    figures: [a4()],
  } as unknown as FiguresReply;
  await page.route(FIGURES_READ, (route) => route.fulfill({ json: reply }));
  await signIn(page, 'head');
  await page.goto('/analytics/breakdowns?screen=a4-manpower');
  const toggle = page.getByRole('group', { name: 'Specialization view', exact: true });
  await expect(page.getByRole('columnheader', { name: 'Turning Cen…', exact: true })).toBeVisible();
  // The code table is not drawn as a table of its own under the card.
  await expect(page.getByRole('columnheader', { name: 'MECH', exact: true })).toHaveCount(0);
  await toggle.getByRole('button', { name: 'By Fault Code', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'MECH', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'NO DT', exact: true })).toBeVisible();
  await expect(page.getByText('Not computed yet', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: 'Turning Cen…', exact: true })).toHaveCount(
    0,
  );
  await toggle.getByRole('button', { name: 'By Category', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Turning Cen…', exact: true })).toBeVisible();
});
