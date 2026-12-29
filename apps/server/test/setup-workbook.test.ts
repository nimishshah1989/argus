import readXlsxFile from 'read-excel-file/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SETUP_TEMPLATES,
  WORKBOOK_COMPANY_QUESTIONS,
  WORKBOOK_STATUS_HEADER,
  setupHeaderKey,
  type SetupTemplateStep,
  type SetupWorkbookProgress,
  type SetupWorkbookResult,
} from '@uptimo/shared';
import { workbookBytes, type Sheet } from '@uptimo/shared/xlsx';
import { startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

/**
 * The whole company from one workbook (ADR 0360). Every name and number here is invented. Plant B starts with one
 * segment (CNC), one group (VC), one machine (VC-01) and one shift (DAY).
 */
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());

const admin = () => f.tokens['b-admin']!;
type Grid = (string | number)[][];

async function download(): Promise<Map<string, Grid>> {
  const res = await f.call('GET', '/api/v1/setup/workbook', admin());
  expect(res.statusCode).toBe(200);
  expect(res.headers['content-disposition']).toContain('uptimo-setup-workbook.xlsx');
  const sheets = (await readXlsxFile(res.rawPayload)) as { sheet: string; data: unknown[][] }[];
  return new Map(
    sheets.map((s) => [s.sheet, s.data.map((row) => row.map((cell) => (cell ?? '') as string))]),
  );
}

/** Writes values under a tab's headings, from the first data row, by column key. */
function fill(
  book: Map<string, Grid>,
  tab: string,
  step: SetupTemplateStep,
  rows: Record<string, string>[],
) {
  const grid = book.get(tab)!;
  const head = grid[0]!.map((h) => setupHeaderKey(String(h)));
  for (const values of rows) {
    const row = head.map(() => '') as (string | number)[];
    for (const [key, value] of Object.entries(values)) {
      const header = SETUP_TEMPLATES[step].find((c) => c.key === key)!.header;
      row[head.indexOf(setupHeaderKey(header))] = value;
    }
    grid.push(row);
  }
}

const bytes = (book: Map<string, Grid>): Buffer =>
  Buffer.from(workbookBytes([...book].map(([name, rows]): Sheet => ({ name, rows }))));

function send(
  path: 'check' | 'load' | 'checked-copy',
  body: Buffer,
  token = admin(),
  host = 'plant-b',
): Promise<Res> {
  return f.app.inject({
    method: 'POST',
    url: `/api/v1/setup/workbook/${path}`,
    headers: {
      host: `${host}.localhost`,
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent('setup.xlsx'),
      authorization: `Bearer ${token}`,
    },
    payload: body,
  });
}

const tabOf = (result: SetupWorkbookResult, step: SetupTemplateStep) =>
  result.tabs.find((t) => t.step === step);

describe('the setup workbook', () => {
  it('has a start tab, a company tab, one tab per list with help and example rows, and a column guide', async () => {
    const book = await download();
    const names = [...book.keys()];
    expect(names[0]).toBe('Start here');
    expect(names[1]).toBe('Your company');
    expect(names.at(-1)).toBe('Column guide');
    expect(names).toEqual(expect.arrayContaining(['Segments', 'Machines', 'People', 'Shifts']));
    const machines = book.get('Machines')!;
    expect(machines[0]!.at(-1)).toBe(WORKBOOK_STATUS_HEADER);
    expect(machines[0]![0]).toBe('Machine code *');
    expect(machines).toHaveLength(3);
  });

  it('an untouched workbook loads nothing and is refused in words', async () => {
    const res = await send('check', bytes(await download()));
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toContain('No list in this file has rows');
  });

  it('checks without saving, then loads every tab in order, so a machine finds a segment typed two tabs earlier', async () => {
    const book = await download();
    book.get('Your company')![2]![1] = '3';
    fill(book, 'Segments', 'segments', [{ code: 'UTL', name: 'Utilities' }]);
    fill(book, 'Machines', 'machines', [
      { code: 'CP-07', category: 'Compressor', segmentCode: 'UTL' },
      { code: 'CP-08', category: 'Compressor', segmentCode: 'NOPE' },
    ]);
    const checked = await send('check', bytes(book));
    expect(checked.statusCode, checked.body).toBe(200);
    const check = checked.json() as SetupWorkbookResult;
    expect(check.loaded).toBe(false);
    expect(check.targets).toEqual({ machines: 3, people: null, notKept: [] });
    expect(tabOf(check, 'segments')!.counts.new).toBe(1);
    const machineRows = tabOf(check, 'machines')!.rows;
    // Row numbers are the ones the person sees in Excel: headings, help and example sit above row 4.
    expect(machineRows.map((r) => [r.row, r.state])).toEqual([
      [4, 'new'],
      [5, 'error'],
    ]);
    const segments = async () =>
      (
        (await f.call('GET', '/api/v1/segments', admin())).json() as { items: { code: string }[] }
      ).items.map((s) => s.code);
    expect(await segments()).not.toContain('UTL');

    const loaded = await send('load', bytes(book));
    expect(loaded.statusCode, loaded.body).toBe(200);
    expect((loaded.json() as SetupWorkbookResult).loaded).toBe(true);
    expect(await segments()).toContain('UTL');

    // The same file again changes nothing, and the next download remembers the company's answers.
    const again = (await send('load', bytes(book))).json() as SetupWorkbookResult;
    expect(tabOf(again, 'machines')!.counts).toMatchObject({ new: 0, same: 1, error: 1 });
    const next = await download();
    const answered = next
      .get('Your company')!
      .find((row) => row[0] === WORKBOOK_COMPANY_QUESTIONS.machines);
    expect(answered?.[1]).toBe(3);
  });

  it('answers a checked copy: the same workbook with Uptimo’s word on every row, which loads again as it is', async () => {
    const book = await download();
    fill(book, 'Machines', 'machines', [
      { code: 'CP-07', category: 'Compressor' },
      { code: 'CP-09', category: 'Compressor', segmentCode: 'NOPE' },
    ]);
    const res = await send('checked-copy', bytes(book));
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['content-disposition']).toContain('uptimo-setup-checked.xlsx');
    const sheets = (await readXlsxFile(res.rawPayload)) as { sheet: string; data: unknown[][] }[];
    const machines = sheets.find((s) => s.sheet === 'Machines')!.data;
    expect(machines[3]![0]).toBe('CP-07');
    expect(String(machines[3]!.at(-1))).toMatch(/^(✓ Already in Uptimo|Will change)/);
    expect(String(machines[4]!.at(-1))).toMatch(/^⚠ /);
    // The copy is itself a valid workbook: the statuses are Uptimo's column and are never read as data.
    const again = await send('check', Buffer.from(res.rawPayload));
    expect(again.statusCode, again.body).toBe(200);
    expect(tabOf(again.json() as SetupWorkbookResult, 'machines')!.rows).toHaveLength(2);
  });

  it('shows progress per list against the company’s own totals, and no overall figure without both totals', async () => {
    const res = await f.call('GET', '/api/v1/setup/progress', admin());
    expect(res.statusCode, res.body).toBe(200);
    const progress = res.json() as SetupWorkbookProgress;
    const machines = progress.lists.find((l) => l.step === 'machines')!;
    // Plant B had VC-01, and the workbook added CP-07; the company said it has 3.
    expect(machines).toMatchObject({
      done: 2,
      total: 3,
      percent: 66,
      state: 'partial',
      must: true,
    });
    expect(machines.missing).toBe('1 machine still to add');
    expect(machines.toFix).toBe(1);
    // The company gave no people total yet, so People has no percentage rather than a guessed one.
    expect(progress.lists.find((l) => l.step === 'people')).toMatchObject({
      percent: null,
      state: 'no-total',
    });
    expect(progress.ready).toBe(false);
    expect(progress.inUse).toBe(false);
    // Without the people total the rows to count against are not known, so there is no overall figure (rule 7).
    expect(progress.percent).toBeNull();
  });

  it('is the admin’s alone', async () => {
    const res = await send('check', bytes(await download()), f.tokens['technician']!, 'plant-a');
    expect(res.statusCode).toBe(403);
  });
});
