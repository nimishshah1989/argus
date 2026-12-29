import { readSheet } from 'read-excel-file/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SETUP_TEMPLATES, type SetupPreview } from '@uptimo/shared';
import { workbookBytes } from '@uptimo/shared/xlsx';
import { withTenant } from '../src/kernel/index.js';
import { B, M_B, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

/**
 * The template a plant downloads (S83, ADR 0346): dropdowns from the plant's own lists, and PM plans listing every
 * machine with its code locked. Every name here is invented. Plant B has segment CNC, group VC, machine VC-01 (made a
 * VMC here) and shift DAY.
 */
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
  await withTenant(f.admin, B, (tx) =>
    tx.query("UPDATE machine SET category = 'VMC' WHERE id = $1", [M_B]),
  );
}, 180_000);
afterAll(async () => f.stop());

const admin = () => f.tokens['b-admin']!;
const headings = (step: 'pm-plans' | 'machines') =>
  SETUP_TEMPLATES[step].map((c) => (c.required ? `${c.header} *` : c.header));

async function template(step: string): Promise<{ bytes: Buffer; text: string }> {
  const res = await f.call('GET', `/api/v1/setup/templates/${step}`, admin());
  expect(res.statusCode).toBe(200);
  const bytes = Buffer.from(res.rawPayload);
  // A stored zip: every part is plain XML inside the bytes.
  return { bytes, text: bytes.toString('utf8') };
}

function upload(step: string, bytes: Buffer): Promise<Res> {
  return f.app.inject({
    method: 'POST',
    url: `/api/v1/setup/${step}/preview`,
    headers: {
      host: 'plant-b.localhost',
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(`${step}.xlsx`),
      authorization: `Bearer ${admin()}`,
    },
    payload: bytes,
  });
}

describe('the downloaded template', () => {
  it('offers the plant’s own segments and groups as dropdowns on the machines file, on a hidden lists sheet', async () => {
    const { bytes, text } = await template('machines');
    const grid = await readSheet(bytes);
    expect(grid).toEqual([headings('machines')]);
    expect(text).toContain('state="hidden"');
    expect(text).toMatch(
      /<dataValidation type="list"[^>]*sqref="C2:C\d+"><formula1>'Dropdown lists'!/,
    );
    expect(text).toContain('<sheetProtection');
    const lists = await readSheet(bytes, 'Dropdown lists');
    const head = lists[0]!.map(String);
    const segment = head.indexOf('Segment code');
    expect(lists.slice(1).map((row) => row[segment])).toContain('CNC');
    expect(lists.slice(1).map((row) => row[head.indexOf('Machine type')])).toContain('VMC');
    expect(lists.slice(1).map((row) => row[head.indexOf('Criticality')])).toEqual(['A', 'B', 'C']);
  });

  it('lists every machine on the PM plans file; a row left as it came is skipped, a filled one is checked', async () => {
    const { bytes } = await template('pm-plans');
    const grid = await readSheet(bytes);
    const columns = SETUP_TEMPLATES['pm-plans'].map((c) => c.key);
    expect(grid[0]).toEqual(headings('pm-plans'));
    expect(grid).toHaveLength(2);
    expect(grid[1]![columns.indexOf('machineCode')]).toBe('VC-01');
    expect(grid[1]![columns.indexOf('category')]).toBe('VMC');

    const untouched = await upload('pm-plans', bytes);
    expect(untouched.statusCode).toBe(422);
    expect(untouched.json().error.message).toBe('The file has headings but no rows under them.');

    const filled = grid.map((row) => row.map((cell) => (cell === null ? '' : String(cell))));
    filled[1]![columns.indexOf('intervalDays')] = '90';
    const previewed = await upload(
      'pm-plans',
      Buffer.from(workbookBytes([{ name: 'PM plans', rows: filled }])),
    );
    expect(previewed.statusCode, previewed.body).toBe(200);
    const preview = previewed.json() as SetupPreview;
    expect(preview.rows).toHaveLength(1);
    expect(preview.rows[0]!.state).toBe('new');
  });
});
