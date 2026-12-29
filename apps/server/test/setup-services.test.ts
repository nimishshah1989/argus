import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SETUP_TEMPLATES, type SetupPreview } from '@uptimo/shared';
import { workbookBytes } from '@uptimo/shared/xlsx';
import { startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

/**
 * The services file of company setup (ADR 0343): one line per machine and type, the type checked against the
 * company's own list, and a second file for the same machine and type renewing the line in place. Invented data.
 * Plant B has one machine, VC-01.
 */
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());

type Cell = string | number;
const admin = () => f.tokens['b-admin']!;
const HEADERS = SETUP_TEMPLATES.services.map((c) => c.header);
const xlsx = (rows: Cell[][]): Buffer =>
  Buffer.from(workbookBytes([{ name: 'Sheet1', rows: [HEADERS, ...rows] }]));

function upload(bytes: Buffer): Promise<Res> {
  return f.app.inject({
    method: 'POST',
    url: '/api/v1/setup/services/preview',
    headers: {
      host: 'plant-b.localhost',
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent('services.xlsx'),
      authorization: `Bearer ${admin()}`,
    },
    payload: bytes,
  });
}

async function load(rows: Cell[][]): Promise<SetupPreview> {
  const previewed = await upload(xlsx(rows));
  expect(previewed.statusCode, previewed.body).toBe(200);
  const preview = previewed.json() as SetupPreview;
  const applied = await f.call('POST', `/api/v1/setup/batches/${preview.batchId}/apply`, admin());
  expect(applied.statusCode, applied.body).toBe(200);
  return preview;
}

const lines = async () =>
  (
    (await f.call('GET', '/api/v1/settings/registers', admin())).json() as {
      items: Array<Record<string, unknown>>;
    }
  ).items;

describe('the services file', () => {
  it('loads an AMC line with its end worked out, and names a bad type and an unknown machine', async () => {
    const preview = await load([
      [
        'VC-01',
        'AMC and warranty',
        'AMC (Comprehensive)',
        '2026-01-01',
        12,
        'Machine maker',
        'AMC-1',
      ],
      ['VC-01', 'Legal test', 'No such test', '2026-03-05', 12, '', ''],
      ['XX-99', 'AMC and warranty', 'AMC (Comprehensive)', '2026-01-01', 12, '', ''],
    ]);
    expect(preview.rows.map((r) => r.state)).toEqual(['new', 'error', 'error']);
    expect(preview.rows[1]!.problem).toContain('not set up under Legal test');
    expect(preview.rows[2]!.problem).toContain('XX-99');
    const [line] = await lines();
    expect(line).toMatchObject({
      kind: 'amc',
      startsOn: '2026-01-01',
      endsOn: '2026-12-31',
      months: 12,
      vendor: 'Machine maker',
      leadDays: 15,
    });
  });

  it('renews the same machine and type in place instead of adding a second line', async () => {
    const preview = await load([
      [
        'VC-01',
        'AMC and warranty',
        'amc (comprehensive)',
        '2027-01-01',
        24,
        'Machine maker',
        'AMC-2',
      ],
    ]);
    expect(preview.rows[0]!.state).toBe('change');
    const all = await lines();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      startsOn: '2027-01-01',
      endsOn: '2028-12-31',
      reference: 'AMC-2',
    });
  });
});
