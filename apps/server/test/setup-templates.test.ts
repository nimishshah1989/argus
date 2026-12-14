import { readSheet } from 'read-excel-file/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SETUP_TEMPLATES,
  setupHeaderKey,
  type SetupPreview,
  type SetupTemplateStep,
} from '@uptimo/shared';
import { workbookBytes } from '@uptimo/shared/xlsx';
import { withTenant } from '../src/kernel/index.js';
import { dropUnloadedSetupBatches } from '../src/modules/imports/index.js';
import { B, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

/**
 * Company setup from files (ADR 0135). Every name and number here is invented. Plant B starts with one segment
 * (CNC), one group (VC), one machine (VC-01) and one shift (DAY); its admin loads the rest from files.
 */
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());

type Cell = string | number;
const admin = () => f.tokens['b-admin']!;

/** A file of the step: the template's own headings unless the test gives its own. */
const xlsx = (rows: Cell[][]): Buffer => Buffer.from(workbookBytes([{ name: 'Sheet1', rows }]));
const headings = (step: SetupTemplateStep, keys: string[]): string[] =>
  keys.map((key) => SETUP_TEMPLATES[step].find((column) => column.key === key)!.header);

function upload(step: string, bytes: Buffer, token = admin(), host = 'plant-b'): Promise<Res> {
  return f.app.inject({
    method: 'POST',
    url: `/api/v1/setup/${step}/preview`,
    headers: {
      host: `${host}.localhost`,
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(`${step}.xlsx`),
      authorization: `Bearer ${token}`,
    },
    payload: bytes,
  });
}

const apply = (batchId: string, token = admin()) =>
  f.call('POST', `/api/v1/setup/batches/${batchId}/apply`, token);

/** Preview a file and load it; the test reads both replies. */
async function load(step: SetupTemplateStep, keys: string[], rows: Cell[][]) {
  const previewed = await upload(step, xlsx([headings(step, keys), ...rows]));
  expect(previewed.statusCode, previewed.body).toBe(200);
  const preview = previewed.json() as SetupPreview;
  const applied = await apply(preview.batchId);
  expect(applied.statusCode, applied.body).toBe(200);
  return { preview, applied: applied.json() as { counts: SetupPreview['counts'] } };
}

const list = async (path: string) =>
  ((await f.call('GET', `/api/v1/${path}`, admin())).json() as { items: Record<string, unknown>[] })
    .items;

describe('the template', () => {
  it('downloads as a workbook whose first sheet holds exactly the headings the upload accepts', async () => {
    const res = await f.call('GET', '/api/v1/setup/templates/machines', admin());
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toContain('argus-setup-machines.xlsx');
    const grid = await readSheet(res.rawPayload);
    expect(grid).toHaveLength(1);
    expect(grid[0]).toEqual(
      SETUP_TEMPLATES.machines.map((c) => (c.required ? `${c.header} *` : c.header)),
    );
    // The empty template is itself a valid file with nothing to load, never a file of sample rows.
    const empty = await upload('machines', Buffer.from(res.rawPayload));
    expect(empty.statusCode).toBe(422);
    expect(empty.json().error.message).toBe('The file has headings but no rows under them.');
  });

  it('is the admin’s alone, and an unknown step is not found', async () => {
    expect(
      (await f.call('GET', '/api/v1/setup/templates/machines', f.tokens.head!)).statusCode,
    ).toBe(403);
    expect((await f.call('GET', '/api/v1/setup', f.tokens.head!)).statusCode).toBe(403);
    expect((await f.call('GET', '/api/v1/setup/templates/rockets', admin())).statusCode).toBe(404);
  });
});

describe('a file that is not the template', () => {
  it('is refused whole, naming the column that does not belong and the columns that do', async () => {
    const res = await upload(
      'machines',
      xlsx([
        ['Machine code', 'Colour'],
        ['TC-90', 'green'],
      ]),
    );
    expect(res.statusCode).toBe(422);
    const { message, field } = res.json().error;
    expect(field).toBe('file');
    expect(message).toContain('Column "Colour" is not part of the Machines template');
    expect(message).toContain('Machine code, Machine type, Segment code');
    expect(message).toContain('Download the Machines template again');
    expect(await list('machines')).toHaveLength(1);
  });

  it('is refused when a required column is missing, appears twice, or the file is not a sheet', async () => {
    const missing = await upload('machines', xlsx([['Make'], ['Acme']]));
    expect(missing.json().error.message).toContain('Column "Machine code" is missing');
    const twice = await upload(
      'machines',
      xlsx([
        ['Machine code', 'machine code *'],
        ['A', 'B'],
      ]),
    );
    expect(twice.json().error.message).toBe('Column "Machine code" appears twice.');
    const binary = await upload('machines', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]));
    expect(binary.json().error.message).toContain('Old .xls files are not read');
  });
});

describe('setting a plant up from files', () => {
  it('previews without writing, then loads segments, groups, machines, shifts, people and PM plans', async () => {
    const segments = await load(
      'segments',
      ['code', 'name', 'sort', 'showOnBoard'],
      [
        ['UTIL', 'Utilities', 2, 'No'],
        ['cnc', 'CNC', '', ''],
      ],
    );
    expect(segments.preview.counts).toEqual({ new: 1, change: 0, same: 1, error: 0 });
    expect((await list('segments')).find((s) => s.code === 'UTIL')).toMatchObject({
      name: 'Utilities',
      sort: 2,
      showOnBoard: false,
    });

    await load('groups', ['segmentCode', 'code', 'name'], [['UTIL', 'AIR', 'Compressed air']]);

    const machinesFile = xlsx([
      headings('machines', [
        'code',
        'category',
        'segmentCode',
        'groupCode',
        'cell',
        'criticality',
        'make',
        'year',
      ]),
      ['CP-01', 'Compressor', 'UTIL', 'AIR', 'Air room', 'A', 'Acme Air', 2019],
      [7, 'VMC', 'CNC', 'VC', 'Cell 3', '', 'Acme Tools', '2021'],
    ]);
    const previewed = (await upload('machines', machinesFile)).json() as SetupPreview;
    expect(previewed.counts).toEqual({ new: 2, change: 0, same: 0, error: 0 });
    expect(previewed.rows.map((r) => [r.row, r.label, r.state])).toEqual([
      [2, 'CP-01', 'new'],
      [3, '7', 'new'],
    ]);
    // A preview is the load, undone: nothing is in the plant and nothing is in the audit trail yet.
    expect(await list('machines')).toHaveLength(1);
    expect((await apply(previewed.batchId)).json().counts.new).toBe(2);
    const machines = await list('machines');
    const air = (await list('groups')).find((g) => g.code === 'AIR')!;
    expect(machines.find((m) => m.code === 'CP-01')).toMatchObject({
      category: 'Compressor',
      criticality: 'A',
      groupId: air.id,
      segmentId: air.segmentId,
      year: 2019,
      status: 'active',
    });
    expect(machines.find((m) => m.code === '7')).toMatchObject({ criticality: 'B', year: 2021 });
    const audits = await f.admin.query(
      "SELECT action FROM audit_log WHERE tenant_id = $1 AND action IN ('machine.create', 'setup.load') ORDER BY action",
      [B],
    );
    expect(audits.rows.filter((r) => r.action === 'machine.create')).toHaveLength(2);
    // Checking a file writes nothing to the audit trail; each load writes one line.
    const loads = audits.rows.filter((r) => r.action === 'setup.load').length;
    expect(loads).toBeGreaterThan(0);
    await upload('machines', xlsx([headings('machines', ['code']), ['TW-NOT-LOADED']]));
    const after = await f.admin.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE tenant_id = $1 AND action IN ('machine.create', 'setup.load')",
      [B],
    );
    expect(after.rows[0].n).toBe(audits.rows.length);

    // 0.625 of a day is 15:00: a time cell that Excel stored as a number reads like one typed as text.
    await load(
      'shifts',
      ['code', 'name', 'startsAt', 'endsAt'],
      [
        ['1', 'First', '7:00', 0.625],
        ['3', 'Third', '23:00', '07:00'],
      ],
    );
    expect((await list('shifts')).find((s) => s.code === '3')).toMatchObject({
      startsAt: '23:00',
      endsAt: '07:00',
      crossesMidnight: true,
    });
    expect((await list('shifts')).find((s) => s.code === '1')).toMatchObject({ endsAt: '15:00' });

    await load(
      'people',
      ['name', 'shortName', 'phone', 'team', 'title', 'defaultShift'],
      [
        ['Test Fitter One', 'One', '+919900000001', 'Maintenance', 'Fitter', '1'],
        ['Test Operator Two', '', '', 'production', 'Operator', ''],
      ],
    );
    const people = await list('people');
    expect(people.find((p) => p.name === 'Test Fitter One')).toMatchObject({
      team: 'maintenance',
      phone: '+919900000001',
      defaultShift: '1',
      active: true,
    });

    await load(
      'pm-plans',
      ['title', 'machineCode', 'category', 'intervalDays', 'lastDoneOn'],
      [
        ['Quarterly PM', 'CP-01', '', 90, '14-11-2026'],
        ['Half-yearly PM', '', 'VMC', '180', ''],
      ],
    );
    const plans = await list('settings/pm-plans');
    expect(plans.find((p) => p.title === 'Quarterly PM')).toMatchObject({
      machineId: machines.find((m) => m.code === 'CP-01')!.id,
      intervalDays: 90,
      lastDoneOn: '2026-11-14',
      active: true,
    });
    expect(plans.find((p) => p.title === 'Half-yearly PM')).toMatchObject({ category: 'VMC' });

    const progress = (await f.call('GET', '/api/v1/setup', admin())).json() as {
      steps: { step: string; count: number | null; lastLoadedAt: string | null }[];
    };
    const step = (id: string) => progress.steps.find((s) => s.step === id)!;
    expect(step('machines')).toMatchObject({ count: 3 });
    expect(step('machines').lastLoadedAt).not.toBeNull();
    expect(step('pm-plans').count).toBe(2);
    expect(step('company')).toEqual({ step: 'company', count: null, lastLoadedAt: null });
    expect(step('glossary').lastLoadedAt).toBeNull();
  });

  it('loads the same file again without changing anything, and shows what a corrected file changes', async () => {
    const keys = ['code', 'category', 'make', 'model'];
    await load('machines', keys, [['TC-90', 'Lathe', 'Acme Tools', '']]);
    const again = await load('machines', keys, [['TC-90', 'Lathe', 'Acme Tools', '']]);
    expect(again.applied.counts).toEqual({ new: 0, change: 0, same: 1, error: 0 });
    // An empty cell never erases: the make stays, the model is added.
    const fixed = await load('machines', keys, [['tc-90', '', '', 'T-200']]);
    expect(fixed.preview.rows[0]).toMatchObject({ state: 'change', changed: ['Model'] });
    expect((await list('machines')).find((m) => m.code === 'TC-90')).toMatchObject({
      make: 'Acme Tools',
      model: 'T-200',
    });
  });

  it('loads the good rows and says, row by row, why the others were left out', async () => {
    const { preview, applied } = await load(
      'machines',
      ['code', 'segmentCode', 'year', 'criticality'],
      [
        ['TC-91', 'CNC', 2020, 'C'],
        ['TC-92', 'PAINT', 2020, ''],
        ['TC-93', 'CNC', 'old', ''],
        ['TC-91', 'CNC', 2020, ''],
        ['VC-01', '', '', 'A'],
        ['TC-94', '', '', 'Z'],
      ],
    );
    expect(preview.counts).toEqual({ new: 1, change: 0, same: 0, error: 5 });
    expect(applied.counts).toEqual(preview.counts);
    expect(preview.rows.map((r) => r.problem)).toEqual([
      null,
      'Segment "PAINT" is not set up yet. Load the Segments file first.',
      '"Year" should be a number, but the file says "old"',
      '"TC-91" is already on row 2 of this file',
      expect.stringContaining('criticality of a machine that already exists'),
      '"Criticality" should be one of A, B, C, but the file says "Z"',
    ]);
    const codes = (await list('machines')).map((m) => m.code);
    expect(codes).toContain('TC-91');
    expect(codes).not.toContain('TC-92');
    expect(codes).not.toContain('TC-94');
  });

  it('reads a CSV the same way, quoted commas and a byte-order mark included', async () => {
    const csv =
      '\uFEFFWord used on the floor,English meaning,Written in\r\n"bandh, chhe","stopped, not running",gu-Latn\r\n';
    const res = await upload('glossary', Buffer.from(csv, 'utf8'));
    expect(res.statusCode, res.body).toBe(200);
    await apply((res.json() as SetupPreview).batchId);
    expect((await list('settings/glossary')).find((t) => t.source === 'bandh, chhe')).toMatchObject(
      { english: 'stopped, not running', direction: 'gu-Latn' },
    );
  });

  it('refuses a person whose shift is not set up and a second person with a taken number', async () => {
    const { preview } = await load(
      'people',
      ['name', 'phone', 'team', 'defaultShift'],
      [
        ['Test Helper Three', '+919900000003', 'maintenance', 'NIGHT'],
        ['Test Helper Four', '+919900000001', 'maintenance', ''],
        ['Test Helper Five', '98765', 'maintenance', ''],
      ],
    );
    expect(preview.rows.map((r) => r.problem)).toEqual([
      'Shift "NIGHT" is not set up yet. Load the Shifts file first.',
      'That phone number belongs to another person',
      expect.stringContaining('Use the international format'),
    ]);
  });
});

describe('an upload once it is loaded', () => {
  it('cannot be loaded twice, keeps no copy of what the rows said, and belongs to its own plant', async () => {
    const { preview } = await load('people', ['name', 'team'], [['Test Vendor Six', 'vendor']]);
    expect((await apply(preview.batchId)).statusCode).toBe(409);
    const stored = await f.admin.query(
      'SELECT status, payload FROM import_row WHERE batch_id = $1',
      [preview.batchId],
    );
    expect(stored.rows).toEqual([{ status: 'imported', payload: {} }]);

    const pending = (
      await upload(
        'people',
        xlsx([headings('people', ['name', 'team']), ['Test Vendor Seven', 'vendor']]),
      )
    ).json() as SetupPreview;
    // Plant A's admin cannot load plant B's upload: to plant A it does not exist.
    expect((await apply(pending.batchId, f.tokens.admin!)).statusCode).toBe(409);
    // A newer upload of the same step replaces the unapplied one and empties its rows.
    await upload(
      'people',
      xlsx([headings('people', ['name', 'team']), ['Test Vendor Eight', 'vendor']]),
    );
    expect((await apply(pending.batchId)).statusCode).toBe(409);
    const replaced = await f.admin.query(
      'SELECT payload, status, error FROM import_row WHERE batch_id = $1',
      [pending.batchId],
    );
    expect(replaced.rows).toEqual([
      { payload: {}, status: 'skipped', error: 'Replaced by a newer upload before it was loaded' },
    ]);
    expect((await list('people')).map((p) => p.name)).not.toContain('Test Vendor Seven');
  });
});

describe('a file that would be half-read', () => {
  const glossaryHead = 'Word used on the floor,English meaning,Written in';

  it('refuses a CSV with a quote mark that does not close a cell, naming the line', async () => {
    const res = await upload('glossary', Buffer.from(`${glossaryHead}\nchalu,"running,gu-Latn\n`));
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toContain('Line 2 of the CSV has a quote mark');
    const stray = await upload(
      'glossary',
      Buffer.from(`${glossaryHead}\nbandh,st"op"ped,gu-Latn\n`),
    );
    expect(stray.statusCode).toBe(422);
  });

  it('refuses a CSV that is not UTF-8 instead of loading garbled names', async () => {
    const latin1 = Buffer.from(`${glossaryHead}\ncaf\u00e9,coffee,en\n`, 'latin1');
    const res = await upload('glossary', latin1);
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toContain('not saved as UTF-8');
  });

  it('refuses a value that sits under no heading, naming the row and the column', async () => {
    const blank = await upload(
      'machines',
      xlsx([
        ['Machine code *', '', 'Make'],
        ['TW-BLANK', 'Lathe', 'Acme Tools'],
      ]),
    );
    expect(blank.statusCode).toBe(422);
    expect(blank.json().error.message).toContain('Row 2 has a value in column B');
    const beyond = await upload('machines', Buffer.from('Machine code\nTW-BEYOND,,,left over\n'));
    expect(beyond.json().error.message).toContain('Row 2 has a value in column D');
    // An empty column between two headings is harmless.
    const gap = await upload(
      'machines',
      xlsx([
        ['Machine code *', '', 'Make'],
        ['TW-GAP', '', 'Acme Tools'],
      ]),
    );
    expect(gap.statusCode, gap.body).toBe(200);
  });

  it('reads a heading with any run of stars without slowing down', () => {
    const started = Date.now();
    expect(setupHeaderKey(`${'*'.repeat(200_000)}x`)).toBe(`${'*'.repeat(200_000)}x`);
    expect(setupHeaderKey('  Machine   code ** ')).toBe('machine code');
    expect(setupHeaderKey('Machine code\t*')).toBe('machine code');
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('an upload nobody loaded', () => {
  it('is closed and emptied by retention after a week, and people rows keep no name in their reason', async () => {
    const left = (
      await upload(
        'people',
        xlsx([headings('people', ['name', 'team']), ['Test Vendor Nine', 'vendor']]),
      )
    ).json() as SetupPreview;
    const week = 8 * 86_400_000;
    await withTenant(f.admin, B, async (tx) => {
      expect(await dropUnloadedSetupBatches(tx, B, { before: new Date(Date.now() - week) })).toBe(
        0,
      );
      // Uploads left by the tests above are closed with it.
      const closed = await dropUnloadedSetupBatches(tx, B, { before: new Date(Date.now() + week) });
      expect(closed).toBeGreaterThanOrEqual(1);
    });
    expect((await apply(left.batchId)).statusCode).toBe(409);
    const rows = await f.admin.query(
      'SELECT payload, status, error FROM import_row WHERE batch_id = $1',
      [left.batchId],
    );
    expect(rows.rows).toEqual([{ payload: {}, status: 'skipped', error: 'Never loaded' }]);

    const twice = ['Test Vendor Ten', 'vendor'];
    const { preview } = await load('people', ['name', 'team'], [twice, twice]);
    expect(preview.rows[1]!.problem).toContain('Test Vendor Ten');
    const kept = await f.admin.query(
      'SELECT error FROM import_row WHERE batch_id = $1 AND status = $2',
      [preview.batchId, 'error'],
    );
    expect(kept.rows).toEqual([
      { error: 'Left out. The reason was shown when the file was checked.' },
    ]);
  });
});
