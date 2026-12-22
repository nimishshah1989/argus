import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTenant } from '../src/kernel/index.js';
import { insertAssetRegister } from '../src/modules/plant/index.js';
import { loadEngineData } from '../src/modules/analytics/index.js';
import { A, M_USED, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * ADR 0229 (bug sweep 22 Dec): the plant's own downloads printed "[P1]" where a name was recorded. Figures that are
 * stored, served or read by the AI keep the redactor; the workbook, report PDFs and audit pack load the text as written.
 */
let f: Fixture;
let id = '';

beforeAll(async () => {
  f = await startFixture();
  id = await withTenant(
    f.db.app,
    A,
    async (tx) =>
      (
        await insertAssetRegister(tx, A, {
          kind: 'amc',
          machineId: M_USED,
          endsOn: '2027-01-30',
          leadDays: 15,
          notes: 'Service for plant-a technician',
        })
      ).id,
  );
});
afterAll(() => f.stop());

const typeOf = async (asRecorded: boolean): Promise<string | null | undefined> =>
  withTenant(
    f.db.app,
    A,
    async (tx) =>
      (await loadEngineData(tx, A, !asRecorded)).amc?.find((line) => line.id === id)?.type,
  );

describe('text in the plant’s own downloads', () => {
  it('keeps the name as recorded for a download, and the placeholder everywhere else', async () => {
    expect(await typeOf(true)).toBe('Service for plant-a technician');
    expect(await typeOf(false)).toMatch(/^Service for \[P\d+\]$/);
  });
});
