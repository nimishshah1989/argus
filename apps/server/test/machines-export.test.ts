import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ExportSheet } from '@uptimo/domain';
import { readWorkbook } from '../../../tools/answer-key/xlsx.js';
import { docHeadsOf } from '../src/modules/plant/index.js';
import { machineSheets } from '../src/modules/reports/workbook-route.js';
import { startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Bhaven's review rows 24 and 34: the Machines register's Excel is the old export's five machine sheets, each headed
 * company, document title, DOC. NO.- number, list title, then the column row; the number and title are the plant's own.
 */

const AS_OF = '2026-11-11';
const NAMES = [
  'CNC Machine Master',
  'Conventional Machines',
  'Process Machines',
  'DG Sets',
  'Utilities',
];

const sheet = (name: string, title: string): ExportSheet => ({
  name,
  rows: [['plant-a'], [title], ['Sr.', 'Machine ID'], [1, 'VC-1']],
});

describe('machineSheets', () => {
  const all = [
    sheet('CNC Machine Master', 'LIST OF CNC MACHINES'),
    sheet('Breakdown Log', 'BREAKDOWN LOG'),
    sheet('DG Sets', 'LIST OF DG SETS'),
  ];

  it('keeps only the register sheets and heads each as the old export, with the default number and title', () => {
    const out = machineSheets(all, undefined);
    expect(out.map((s) => s.name)).toEqual(['CNC Machine Master', 'DG Sets']);
    expect(out[0]!.rows).toEqual([
      ['plant-a'],
      ['LIST OF MACHINERY & UTILITIES'],
      ['DOC. NO.- CE-MTN-F-01'],
      ['LIST OF CNC MACHINES'],
      ['Sr.', 'Machine ID'],
      [1, 'VC-1'],
    ]);
  });

  it("uses the plant's own number and title", () => {
    const out = machineSheets(all, { formNo: 'QA-7', title: 'Plant machinery list' });
    expect(out[1]!.rows.slice(0, 4)).toEqual([
      ['plant-a'],
      ['Plant machinery list'],
      ['DOC. NO.- QA-7'],
      ['LIST OF DG SETS'],
    ]);
  });
});

describe('docHeadsOf', () => {
  it('keeps only the number and title of each register that has one', () => {
    expect(
      docHeadsOf({
        machines: { formNo: 'CE-1', title: 'List', revision: '2' },
        pm: { revision: '3' },
        breakdowns: { formNo: 'CE-4' },
      }),
    ).toEqual({ machines: { formNo: 'CE-1', title: 'List' }, breakdowns: { formNo: 'CE-4' } });
  });

  it('is absent when nothing is set or the value is not the setting', () => {
    expect(docHeadsOf(undefined)).toBeUndefined();
    expect(docHeadsOf({ pm: { revision: '3' } })).toBeUndefined();
    expect(docHeadsOf('nonsense')).toBeUndefined();
  });
});

describe('the Machines register download (part=machines)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'uptimo-machines-'));
  let f: Fixture;
  beforeAll(async () => {
    f = await startFixture();
  });
  afterAll(async () => {
    rmSync(dir, { recursive: true, force: true });
    await f?.stop();
  });

  it('sends the five register sheets headed with the plant number and title, which config also carries', async () => {
    const put = await f.call('PUT', '/api/v1/settings/audit.forms', f.tokens.head!, {
      value: { machines: { formNo: 'QA-MC-01', title: 'Plant machinery', revision: '2' } },
    });
    expect(put.statusCode, put.body).toBe(200);

    const res = await f.call(
      'GET',
      `/api/v1/reports/workbook.xlsx?part=machines&asOf=${AS_OF}`,
      f.tokens.head!,
    );
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="plant-a-machines-${AS_OF}.xlsx"`,
    );
    const file = join(dir, 'machines.xlsx');
    writeFileSync(file, res.rawPayload);
    const sheets = readWorkbook(file);
    expect(Object.keys(sheets)).toEqual(NAMES);
    for (const name of NAMES) {
      expect(sheets[name]!.slice(1, 3), name).toEqual([
        ['Plant machinery'],
        ['DOC. NO.- QA-MC-01'],
      ]);
    }

    const config = await f.call('GET', '/api/v1/config', f.tokens.head!);
    expect(JSON.parse(config.body).docHeads).toEqual({
      machines: { formNo: 'QA-MC-01', title: 'Plant machinery' },
    });
  });

  it('refuses any other part', async () => {
    const res = await f.call('GET', '/api/v1/reports/workbook.xlsx?part=pm', f.tokens.head!);
    expect(res.statusCode).toBe(422);
  });
});
