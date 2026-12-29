import { readSheet } from 'read-excel-file/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PROFILE_KEYS, type SetupApply, type SetupPreview } from '@uptimo/shared';
import { startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * The rule files (ADR 0356): the escalation ladder, the SLA limits and the figures download already filled with
 * what the plant runs now, and loading the same file back changes nothing; one changed cell changes one thing.
 */
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());

const admin = () => f.tokens['b-admin']!;
const host = { host: 'plant-b.localhost' };

async function download(step: string): Promise<string[][]> {
  const got = await f.app.inject({
    method: 'GET',
    url: `/api/v1/setup/templates/${step}`,
    headers: { ...host, authorization: `Bearer ${admin()}` },
  });
  expect(got.statusCode, got.body).toBe(200);
  return (await readSheet(got.rawPayload)).map((row) => row.map((cell) => String(cell ?? '')));
}

async function upload(step: string, rows: string[][], apply = true) {
  const previewed = await f.app.inject({
    method: 'POST',
    url: `/api/v1/setup/${step}/preview`,
    headers: {
      ...host,
      authorization: `Bearer ${admin()}`,
      'content-type': 'application/octet-stream',
      'x-file-name': `${step}.xlsx`,
    },
    payload: Buffer.from(
      (await import('@uptimo/shared/xlsx')).workbookBytes([{ name: 'Sheet1', rows }]),
    ),
  });
  expect(previewed.statusCode, previewed.body).toBe(200);
  const preview = previewed.json() as SetupPreview;
  if (!apply) return { preview };
  const applied = await f.call('POST', `/api/v1/setup/batches/${preview.batchId}/apply`, admin());
  expect(applied.statusCode, applied.body).toBe(200);
  return { preview, applied: applied.json() as SetupApply };
}

describe('the rule files come filled', () => {
  it('figures: every number is on its own row, and one changed value changes only that one', async () => {
    const sheet = await download('figures');
    expect(sheet.length - 1).toBe(PROFILE_KEYS.length);
    const same = await upload('figures', sheet, false);
    expect(same.preview.counts).toEqual({ new: 0, change: 0, same: PROFILE_KEYS.length, error: 0 });
    const hours = sheet.findIndex((row) => row[0] === 'Production hours per day');
    const edited = sheet.map((row, i) => (i === hours ? [row[0]!, '22'] : row));
    const { applied } = await upload('figures', edited);
    expect(applied!.counts.change).toBe(1);
    const again = await download('figures');
    expect(again[hours]).toEqual(['Production hours per day', '22']);
  });

  it('escalation ladder: the starting ladder downloads as rows, and loads back unchanged', async () => {
    const sheet = await download('escalation-ladder');
    expect(sheet.length).toBeGreaterThan(1);
    const { preview } = await upload('escalation-ladder', sheet, false);
    expect(preview.counts.error).toBe(0);
    expect(preview.counts.same).toBe(sheet.length - 1);
  });

  it('SLA: a loaded file downloads back as it was', async () => {
    const heads = (await download('sla'))[0]!;
    const rows = [
      ['S1', '15', '240', 'No'],
      ['S2', '30', '480', 'No'],
      ['S3', '60', '1440', 'No'],
      ['S4', '240', '2880', 'No'],
    ];
    const { applied } = await upload('sla', [heads, ...rows]);
    expect(applied!.counts.new).toBe(4);
    expect((await download('sla')).slice(1)).toEqual(rows);
    const { preview } = await upload('sla', [heads, ['S2', '45', '480', 'No']], false);
    expect(preview.rows[0]!.state).toBe('change');
  });
});
