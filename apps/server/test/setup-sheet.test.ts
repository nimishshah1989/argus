import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SETUP_TEMPLATES, type SetupSheet, type SetupSheetSaved } from '@uptimo/shared';
import { startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * The setup sheet (S90, ADR 0364): rows typed in Uptimo are kept on the company's server and saved through each list's
 * own loader as soon as they are complete. Every code here is invented. Plant B starts with segment CNC and machine VC-01.
 */
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());

const admin = () => f.tokens['b-admin']!;
const width = (step: 'machines' | 'people') => SETUP_TEMPLATES[step].length;
/** A machines row with the code and segment filled, the rest empty. */
const machine = (code: string, segment = '') => {
  const cells = Array<string>(width('machines')).fill('');
  cells[0] = code;
  cells[SETUP_TEMPLATES.machines.findIndex((c) => c.key === 'segmentCode')] = segment;
  return cells;
};

async function save(step: string, rows: { row: number; cells: string[] }[], token = admin()) {
  return f.call('PUT', `/api/v1/setup/sheet/${step}/rows`, token, { rows });
}

describe('the setup sheet', () => {
  it('saves a complete row, keeps an incomplete one as a draft, and says why a row is refused', async () => {
    const res = await save('machines', [
      { row: 1, cells: machine('SH-01', 'CNC') },
      { row: 2, cells: machine('', 'CNC') },
      { row: 3, cells: machine('SH-02', 'NOPE') },
    ]);
    expect(res.statusCode, res.body).toBe(200);
    const rows = (res.json() as SetupSheetSaved).rows;
    expect(rows.map((r) => [r.row, r.state])).toEqual([
      [1, 'saved'],
      [2, 'draft'],
      [3, 'problem'],
    ]);
    expect(rows[1]!.message).toBe('Fill Machine code to save');
    expect(rows[2]!.message).toMatch(/NOPE/);
    expect(rows[2]!.message).not.toMatch(/\bfile\b/);

    // The draft is still there the next day: the tab reads back as it was left.
    const sheet = (
      await f.call('GET', '/api/v1/setup/sheet/machines', admin())
    ).json() as SetupSheet;
    expect(sheet.rows.map((r) => r.state)).toEqual(['saved', 'draft', 'problem']);
    expect(sheet.rows[0]!.cells[0]).toBe('SH-01');
    expect(sheet.inUptimo).toBe(2);
    // The segment column offers the codes the Segments list has in Uptimo.
    expect(sheet.choices.segmentCode).toContain('CNC');
  });

  it('refuses a code typed twice on the sheet, and fixing a row saves it', async () => {
    const twice = (await save('machines', [{ row: 4, cells: machine('SH-01', 'CNC') }])).json();
    expect((twice as SetupSheetSaved).rows[0]).toMatchObject({
      state: 'problem',
      message: 'Machine code "SH-01" is already on row 1',
    });
    const fixed = (await save('machines', [{ row: 3, cells: machine('SH-02', 'CNC') }])).json();
    expect((fixed as SetupSheetSaved).rows[0]!.state).toBe('saved');
  });

  it('takes an emptied row off the sheet and leaves what it saved in Uptimo', async () => {
    await save('machines', [{ row: 1, cells: machine('') }]);
    const sheet = (
      await f.call('GET', '/api/v1/setup/sheet/machines', admin())
    ).json() as SetupSheet;
    expect(sheet.rows.map((r) => r.row)).toEqual([2, 3, 4]);
    expect(sheet.inUptimo).toBe(3);
  });

  it('keeps no name or number of a saved person on the sheet', async () => {
    const cells = Array<string>(width('people')).fill('');
    cells[SETUP_TEMPLATES.people.findIndex((c) => c.key === 'name')] = 'Test Sheet Person';
    cells[SETUP_TEMPLATES.people.findIndex((c) => c.key === 'team')] = 'maintenance';
    const res = await save('people', [{ row: 1, cells }]);
    expect(res.statusCode, res.body).toBe(200);
    expect((res.json() as SetupSheetSaved).rows[0]).toMatchObject({ state: 'saved', cells: [] });
  });

  it('is the admin’s alone, and an unknown list is not found', async () => {
    expect(
      (await save('machines', [{ row: 1, cells: machine('X') }], f.tokens['technician']!))
        .statusCode,
    ).toBe(403);
    expect((await f.call('GET', '/api/v1/setup/sheet/nothing', admin())).statusCode).toBe(404);
    // Logins come only through their own upload, which shows the one-time passwords.
    expect((await f.call('GET', '/api/v1/setup/sheet/logins', admin())).statusCode).toBe(404);
  });
});
