import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SETUP_TEMPLATES, type SetupPreview, type SetupTemplateStep } from '@uptimo/shared';
import { workbookBytes } from '@uptimo/shared/xlsx';
import { startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

/**
 * The PM files of company setup (ADR 0345): plans for the full PM and every PM type, and checklists one point a row.
 * Every name and number here is invented. A file never removes anything, and its preview says what it would change.
 */
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());

type Cell = string | number;
type Item = Record<string, unknown>;
const admin = () => f.tokens['b-admin']!;
const xlsx = (rows: Cell[][]): Buffer => Buffer.from(workbookBytes([{ name: 'Sheet1', rows }]));
const headings = (step: SetupTemplateStep, keys: string[]): string[] =>
  keys.map((key) => SETUP_TEMPLATES[step].find((column) => column.key === key)!.header);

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

async function preview(step: SetupTemplateStep, keys: string[], rows: Cell[][]) {
  const res = await upload(step, xlsx([headings(step, keys), ...rows]));
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as SetupPreview;
}

async function load(step: SetupTemplateStep, keys: string[], rows: Cell[][]) {
  const shown = await preview(step, keys, rows);
  const applied = await f.call('POST', `/api/v1/setup/batches/${shown.batchId}/apply`, admin());
  expect(applied.statusCode, applied.body).toBe(200);
  return shown;
}

const list = async (path: string) =>
  ((await f.call('GET', `/api/v1/${path}`, admin())).json() as { items: Item[] }).items;
const states = (p: SetupPreview) => p.rows.map((r) => [r.label, r.state, r.problem ?? r.changed]);

const PLAN = ['machineCode', 'category', 'pmType', 'title', 'intervalDays', 'hours', 'lastDoneOn'];
const POINT = ['category', 'pmType', 'section', 'point', 'mandatory', 'unit', 'min', 'max'];

describe('PM files', () => {
  let lubeId = '';
  beforeAll(async () => {
    await load(
      'machines',
      ['code', 'category'],
      [
        ['TT-11', 'Lathe'],
        ['TT-12', 'Lathe'],
        ['CP-91', 'Compressor'],
      ],
    );
    const made = await f.call('POST', '/api/v1/settings/pm-types', admin(), {
      name: 'Weekly lubrication',
      categories: ['Lathe'],
      intervalDays: 7,
      doneBy: 'maintenance',
    });
    expect(made.statusCode, made.body).toBe(201);
    lubeId = (made.json() as Item).id as string;
  }, 60_000);

  it('plans the full PM and a PM type per machine, and a second load of the same file changes nothing', async () => {
    const rows: Cell[][] = [
      ['TT-11', '', '', '', 90, 4, '01-12-2026'],
      ['', 'Lathe', '', '', 180, '', ''],
      ['TT-11', '', 'Weekly lubrication', '', 14, 0.5, ''],
      ['TT-12', '', 'weekly LUBRICATION', '', '', 1, ''],
    ];
    const first = await load('pm-plans', PLAN, rows);
    expect(states(first)).toEqual([
      ['TT-11: Full PM', 'new', []],
      ['Lathe: Lathe PM', 'new', []],
      ['TT-11: Weekly lubrication', 'change', ['Every (days)', 'Hours']],
      ['TT-12: Weekly lubrication', 'change', ['Hours']],
    ]);
    const plans = await list('settings/pm-plans');
    expect(plans.find((p) => p.title === 'Full PM')).toMatchObject({
      intervalDays: 90,
      standardMinutes: 240,
      lastDoneOn: '2026-12-01',
    });
    expect(plans.find((p) => p.category === 'Lathe' && !p.machineId)).toMatchObject({
      intervalDays: 180,
    });
    const machine = (await list('machines')).find((m) => m.code === 'TT-11')!;
    const typed = (
      (await f.call('GET', `/api/v1/machines/${String(machine.id)}/pm-types`, admin())).json() as {
        items: Item[];
      }
    ).items.find((p) => p.typeId === lubeId);
    expect(typed).toMatchObject({ intervalDays: 14, standardMinutes: 30 });

    const again = await preview('pm-plans', PLAN, rows);
    expect(again.counts).toEqual({ new: 0, change: 0, same: 4, error: 0 });
  });

  it('says why a PM row cannot load, and loads nothing for it', async () => {
    const shown = await preview('pm-plans', PLAN, [
      ['CP-91', '', 'Weekly lubrication', '', 7, '', ''],
      ['', 'Lathe', 'Weekly lubrication', '', 7, '', ''],
      ['TT-11', '', 'Monthly greasing', '', 30, '', ''],
      ['TT-12', '', '', '', '', '', ''],
      ['TT-11', '', 'Weekly lubrication', '', '', -1, ''],
    ]);
    expect(shown.rows.map((r) => r.problem)).toEqual([
      'PM type "Weekly lubrication" is not set for machine type "Compressor". Add it to the type on PM setup first.',
      'A PM type row names one machine: fill "Machine code".',
      'There is no PM type called "Monthly greasing". Add it on PM setup first.',
      'A new plan needs "Every (days)".',
      '"Hours" must be more than 0.',
    ]);
  });

  it('adds checklist points to a machine type’s full PM and to a PM type, without removing any', async () => {
    const first = await load('pm-checklists', POINT, [
      ['Lathe', '', 'Mechanical', 'Spindle oil level', 'Yes', '', '', ''],
      ['Lathe', '', 'Mechanical', 'Spindle run-out', 'Yes', 'mm', 0, 0.01],
      ['Lathe', 'Weekly lubrication', '', 'Grease the slides', '', '', '', ''],
    ]);
    expect(first.counts).toEqual({ new: 3, change: 0, same: 0, error: 0 });
    const kindPlan = (await list('settings/pm-plans')).find(
      (p) => p.category === 'Lathe' && !p.machineId,
    )!;
    expect(kindPlan.checklist).toMatchObject([
      {
        kind: 'tick',
        point: 1,
        label: 'Spindle oil level',
        mandatory: true,
        section: 'Mechanical',
      },
      { kind: 'reading', point: 2, label: 'Spindle run-out', unit: 'mm', min: 0, max: 0.01 },
    ]);
    const lube = (await list('settings/pm-types')).find((t) => t.id === lubeId)!;
    expect(lube.checklist).toMatchObject([{ kind: 'tick', point: 1, label: 'Grease the slides' }]);

    // A second file with one point changed and one new: the third point stays, nothing is renumbered.
    const second = await load('pm-checklists', POINT, [
      ['Lathe', 'Full PM', '', 'spindle run-out', '', 'mm', 0, 0.02],
      ['Lathe', '', '', 'Coolant level', '', '', '', ''],
      ['Lathe', '', '', 'Spindle oil level', '', '', '', ''],
    ]);
    expect(states(second)).toEqual([
      ['Lathe · Full PM: spindle run-out', 'change', ['Max']],
      ['Lathe · Full PM: Coolant level', 'new', []],
      ['Lathe · Full PM: Spindle oil level', 'same', []],
    ]);
    const after = (await list('settings/pm-plans')).find((p) => p.id === kindPlan.id)!;
    expect((after.checklist as Item[]).map((i) => [i.point, i.label, i.max ?? null])).toEqual([
      [1, 'Spindle oil level', null],
      [2, 'Spindle run-out', 0.02],
      [3, 'Coolant level', null],
    ]);
  });

  it('says why a checklist row cannot load', async () => {
    const shown = await preview('pm-checklists', POINT, [
      ['Compressor', '', '', 'Drain the water', '', '', '', ''],
      ['Mill', '', '', 'Anything', '', '', '', ''],
      ['Lathe', '', '', 'Tail stock', '', '', 1, ''],
      ['Lathe', '', '', 'Belt', '', 'mm', 5, 2],
      ['Compressor', 'Weekly lubrication', '', 'Oil', '', '', '', ''],
    ]);
    expect(shown.rows.map((r) => r.problem)).toEqual([
      '"Compressor" has no shared full PM yet. Load a PM plans row with Machine type "Compressor" and no machine code first.',
      'No machine has the type "Mill". Check the spelling against the machines list.',
      'A point with "Min" or "Max" is a reading: fill "Unit" too.',
      '"Min" cannot be above "Max".',
      'PM type "Weekly lubrication" is not set for "Compressor". Add it to the type on PM setup first.',
    ]);
  });
});
