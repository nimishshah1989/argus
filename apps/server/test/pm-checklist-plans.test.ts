// ADR 0097: where a checklist comes from and how it is written. The plant module resolves the list a job uses;
// the seed function writes each machine type's list on its category-level plan and nothing else; the head and the
// admin edit a plan's points (text, mandatory, limits) through the PM plans settings resource.
import { withTenant } from '@uptimo/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pmChecklistFor, pmPlanForMachine } from '../src/modules/plant/index.js';
import { upsertCategoryChecklists } from '../src/modules/plant/seed.js';
import { PM_CHECKLISTS } from '../src/seed/pm-checklists.js';
import { A, B, M_B, M_FREE, SEG_A, startFixture, type Fixture } from './plant-settings-fixture.js';

let f: Fixture;
let codeCounter = 0;

const TICK = { id: '1', kind: 'tick', point: 1 };
const TYPE_LIST = [TICK, { id: '2', kind: 'tick', point: 2, mandatory: true }];
const READING = {
  id: '3.bx',
  kind: 'reading',
  point: 3,
  metric: 'bx',
  label: 'Backlash X',
  unit: 'mm',
};

async function machine(category: string | null): Promise<string> {
  codeCounter += 1;
  const row = await f.admin.query(
    'INSERT INTO machine (tenant_id, code, segment_id, category) VALUES ($1, $2, $3, $4) RETURNING id',
    [A, `CP-${codeCounter}`, SEG_A, category],
  );
  return row.rows[0].id as string;
}

async function plan(
  fields: { machineId?: string; category?: string; checklist: unknown[]; active?: boolean },
  tenantId = A,
): Promise<string> {
  const row = await f.admin.query(
    `INSERT INTO pm_plan (tenant_id, machine_id, category, title, interval_days, checklist, active)
     VALUES ($1, $2, $3, 'Preventive maintenance', 90, $4, $5) RETURNING id`,
    [
      tenantId,
      fields.machineId ?? null,
      fields.category ?? null,
      JSON.stringify(fields.checklist),
      fields.active ?? true,
    ],
  );
  return row.rows[0].id as string;
}

/** The list a job on the machine uses, read the way the job's detail and its close read it. */
const checklistOf = (machineId: string, tenantId = A) =>
  withTenant(f.db.app, tenantId, async (client) =>
    pmChecklistFor(
      client,
      tenantId,
      machineId,
      await pmPlanForMachine(client, tenantId, machineId),
    ),
  );

const planRows = async (where: string, values: unknown[]) =>
  (
    await f.admin.query(
      `SELECT id, tenant_id, machine_id, category, title, interval_days, checklist, active,
              updated_at FROM pm_plan WHERE ${where} ORDER BY category, title`,
      values,
    )
  ).rows as Array<Record<string, unknown>>;

beforeAll(async () => {
  f = await startFixture();
}, 180_000);

afterAll(async () => f.stop());

describe('pmChecklistFor', () => {
  it('is the machine plan’s own list when it has points', async () => {
    const id = await machine('Resolver A');
    await plan({ category: 'Resolver A', checklist: TYPE_LIST });
    await plan({ machineId: id, checklist: [TICK] });
    expect(await checklistOf(id)).toEqual([TICK]);
  });

  it('is the list of the active plan of the machine’s type when the machine plan is empty', async () => {
    const id = await machine('Resolver B');
    await plan({ category: 'Resolver B', checklist: [TICK], active: false });
    await plan({ category: 'Resolver B', checklist: TYPE_LIST });
    await plan({ category: 'Resolver other', checklist: [READING] });
    await plan({ machineId: id, checklist: [] });
    expect(await checklistOf(id)).toEqual(TYPE_LIST);
  });

  it('is the type’s list for a machine with no plan of its own', async () => {
    const id = await machine('Resolver B');
    expect(await checklistOf(id)).toEqual(TYPE_LIST);
  });

  it('is empty when there is no list anywhere, and never another plant’s', async () => {
    const none = await machine('Resolver C');
    await plan({ category: 'Resolver C', checklist: TYPE_LIST, active: false });
    await plan({ category: 'Resolver C', checklist: TYPE_LIST }, B);
    await plan({ machineId: none, checklist: [] });
    expect(await checklistOf(none)).toEqual([]);
    expect(await checklistOf(await machine(null))).toEqual([]);
  });
});

describe('upsertCategoryChecklists', () => {
  const upsert = (lists: Parameters<typeof upsertCategoryChecklists>[2], tenantId = A) =>
    withTenant(f.db.app, tenantId, (client) => upsertCategoryChecklists(client, tenantId, lists));
  const categories = PM_CHECKLISTS.map((entry) => entry.category);
  const typePlans = () =>
    planRows('tenant_id = $1 AND machine_id IS NULL AND category = ANY($2)', [A, categories]);

  it('creates one category plan per machine type, with the plant’s default interval', async () => {
    // A machine of the type with a plan of its own: never read, never written.
    const own = await plan({ machineId: await machine('Turning Center'), checklist: [TICK] });
    const before = (await planRows('id = $1', [own]))[0];

    expect(await upsert(PM_CHECKLISTS)).toEqual({ created: 3, updated: 0, unchanged: 0 });
    const rows = await typePlans();
    expect(rows.map((row) => [row.category, row.title, row.interval_days, row.active])).toEqual([
      ['Turning Center', 'Turning Center PM checklist', 182, true],
      ['Vertical Machining Center', 'Vertical Machining Center PM checklist', 182, true],
      ['Vertical Turning Lathe', 'Vertical Turning Lathe PM checklist', 182, true],
    ]);
    expect(rows.map((row) => (row.checklist as unknown[]).length)).toEqual([32, 47, 31]);
    expect(rows[0]!.checklist).toEqual(PM_CHECKLISTS[0]!.items);
    expect((await planRows('id = $1', [own]))[0]).toEqual(before);
    // Another plant got nothing.
    expect(await planRows('tenant_id = $1 AND category = ANY($2)', [B, categories])).toEqual([]);
  });

  it('gives a machine of the type its list, unless the machine plan has its own', async () => {
    const bare = await machine('Vertical Turning Lathe');
    await plan({ machineId: bare, checklist: [] });
    expect(await checklistOf(bare)).toEqual(PM_CHECKLISTS[2]!.items);
  });

  it('changes nothing on a second run', async () => {
    const before = await typePlans();
    expect(await upsert(PM_CHECKLISTS)).toEqual({ created: 0, updated: 0, unchanged: 3 });
    expect(await typePlans()).toEqual(before);
  });

  it('updates only the list of a plan that is there, keeping its title, interval and switch', async () => {
    const [turning] = await typePlans();
    await f.admin.query(
      "UPDATE pm_plan SET title = 'Lathes', interval_days = 91, active = false WHERE id = $1",
      [turning!.id],
    );
    const items = [...PM_CHECKLISTS[0]!.items, { ...READING, id: '30.bx', point: 30, max: 0.02 }];
    const counts = await upsert([
      { category: 'Turning Center', items },
      { category: 'Vertical Machining Center', items: PM_CHECKLISTS[1]!.items },
      { category: 'Horizontal Machining Center', items: [TICK], intervalDays: 365 },
    ]);
    expect(counts).toEqual({ created: 1, updated: 1, unchanged: 1 });
    const after = (await planRows('id = $1', [turning!.id]))[0]!;
    expect(after).toMatchObject({ title: 'Lathes', interval_days: 91, active: false });
    expect(after.checklist).toEqual(items);
    const added = await planRows('tenant_id = $1 AND category = $2', [
      A,
      'Horizontal Machining Center',
    ]);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ machine_id: null, interval_days: 365, checklist: [TICK] });
    // Still one plan per type: the switched-off one was updated, not doubled.
    expect(await typePlans()).toHaveLength(3);
  });

  it('writes in the caller’s plant only', async () => {
    expect(await upsert([{ category: 'Turning Center', items: [TICK] }], B)).toEqual({
      created: 1,
      updated: 0,
      unchanged: 0,
    });
    const mine = await typePlans();
    expect((mine[0]!.checklist as unknown[]).length).toBe(33);
  });
});

describe('the checklist in the PM plans settings resource', () => {
  const head = () => f.tokens.head!;
  let planId = '';
  const put = (body: object, token = head()) =>
    f.call('PUT', `/api/v1/settings/pm-plans/${planId}`, token, body);

  it('creates a plan with its checklist', async () => {
    const res = await f.call('POST', '/api/v1/settings/pm-plans', head(), {
      title: 'VC-01 preventive maintenance',
      machineId: M_FREE,
      intervalDays: '182',
      checklist: [TICK, READING],
    });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().checklist).toEqual([TICK, READING]);
    planId = res.json().id as string;
  });

  it('lets the head set a text, the mandatory mark and the limits, and audits the change', async () => {
    const checklist = [
      { ...TICK, label: 'Check the lubrication oil level', mandatory: true },
      { ...READING, mandatory: true, min: 0, max: 0.02 },
    ];
    const res = await put({ checklist });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().checklist).toEqual(checklist);
    const listed = (await f.call('GET', '/api/v1/settings/pm-plans', head()))
      .json()
      .items.find((row: { id: string }) => row.id === planId);
    expect(listed.checklist).toEqual(checklist);
    expect(await checklistOf(M_FREE)).toEqual(checklist);

    const lines = (
      await f.admin.query(
        `SELECT action, before, after FROM audit_log
          WHERE entity = 'pm_plan' AND entity_id = $1 ORDER BY at, id`,
        [planId],
      )
    ).rows;
    expect(lines.map((line) => line.action)).toEqual(['pmPlan.create', 'pmPlan.update']);
    expect(lines[1].before).toEqual({ checklist: [TICK, READING] });
    expect(lines[1].after).toEqual({ checklist });

    // The same list again is no change, and another field leaves the list alone.
    expect((await put({ checklist })).statusCode).toBe(200);
    expect((await put({ intervalDays: '200' })).json().checklist).toEqual(checklist);
    const actions = await f.admin.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE entity = 'pm_plan' AND entity_id = $1",
      [planId],
    );
    expect(actions.rows[0].n).toBe(3);
  });

  it('refuses a list that breaks the contract and keeps the stored one', async () => {
    const before = await checklistOf(M_FREE);
    for (const checklist of [
      [{ ...READING, min: 0.05, max: 0.02 }],
      [TICK, { ...TICK, point: 2 }],
      [{ ...TICK, id: 'meter' }],
      [{ ...READING, unit: 'furlong' }],
      [{ ...TICK, label: '' }],
      'not a list',
    ]) {
      const res = await put({ checklist });
      expect(res.statusCode, JSON.stringify(checklist)).toBe(422);
    }
    expect(await checklistOf(M_FREE)).toEqual(before);
  });

  it('is for the head and the admin, and for this plant’s plans', async () => {
    expect((await put({ checklist: [] }, f.tokens.technician!)).statusCode).toBe(403);
    expect((await put({ checklist: [TICK] }, f.tokens.admin!)).statusCode).toBe(200);
    const foreign = await plan({ machineId: M_B, checklist: [] }, B);
    const res = await f.call('PUT', `/api/v1/settings/pm-plans/${foreign}`, head(), {
      checklist: [TICK],
    });
    expect(res.statusCode).toBe(404);
  });
});
