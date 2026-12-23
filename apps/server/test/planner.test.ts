import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comparePlans, rosterChecks, type RosterBoard } from '@uptimo/domain/roster';
import type { PlannerBoardReply, PlannerChangesReply, PlannerPlan } from '@uptimo/shared';
import { withTenant } from '../src/kernel/index.js';
import { rosterAvailability, whoIsFree, whoIsOnMachine } from '../src/modules/roster/index.js';
import {
  A,
  SEG_A,
  M_FREE,
  M_USED,
  startFixture,
  type Fixture,
  type Res,
} from './plant-settings-fixture.js';

/**
 * The manpower planner's routes (ADR 0100): the board, the one command that changes it and its undo, positions,
 * saved plans with approval and lock, and what other modules may ask. Names here are invented.
 */

const P = '/api/v1/planner';
const SHIFTS = [
  { code: '1', name: 'First', startsAt: '07:00', endsAt: '15:30' },
  { code: '2', name: 'Second', startsAt: '15:00', endsAt: '23:30' },
  { code: '3', name: 'Third', startsAt: '23:00', endsAt: '07:30' },
];
const RULES = {
  daysPerWeek: 6,
  weeklyOvertimeLimit: { production: null, maintenance: 12 },
  staffRoles: ['Cell leader'],
  staffedSegments: ['CNC'],
};

let f: Fixture;
const person: Record<string, string> = {};
const position: Record<string, string> = {};

const board = async (token = f.tokens.supervisor!): Promise<PlannerBoardReply> =>
  (await f.call('GET', `${P}/board`, token)).json();

const change = (
  changes: object[],
  extra: object = {},
  token = f.tokens.supervisor!,
): Promise<Res> => f.call('POST', `${P}/changes`, token, { changes, ...extra });

const place = (who: string, where: string, shiftCode = '1', hours?: number) => ({
  op: 'place',
  personId: person[who],
  positionId: position[where],
  shiftCode,
  ...(hours ? { hours } : {}),
});

/** The board reply as the rules read it: what the web client does before it counts anything. */
const asBoard = (b: PlannerBoardReply): RosterBoard => ({
  shifts: b.shifts,
  machines: b.machines,
  positions: b.positions,
  people: b.people,
  placements: b.placements,
  staffRoles: b.rules.staffRoles,
});

async function addPerson(key: string, name: string, team: string, extra = ''): Promise<void> {
  const row = await f.admin.query(
    `INSERT INTO person (tenant_id, name, team ${extra ? ', two_machines, two_machines_long' : ''})
     VALUES ($1, $2, $3 ${extra}) RETURNING id`,
    [A, name, team],
  );
  person[key] = row.rows[0].id;
}

async function addPosition(key: string, body: object): Promise<void> {
  const res = await f.call('POST', `${P}/positions`, f.tokens.admin!, body);
  expect(res.statusCode).toBe(201);
  position[key] = res.json().id;
}

beforeAll(async () => {
  f = await startFixture();
  await addPerson('op1', 'Planner Operator One', 'production');
  await addPerson('op2', 'Planner Operator Two', 'production');
  await addPerson('both', 'Planner Operator Both', 'production', ', true, true');
  await addPerson('fitter', 'Planner Fitter One', 'maintenance');
  const saved = await f.call('PUT', `${P}/settings`, f.tokens.admin!, {
    shifts: SHIFTS,
    rules: RULES,
  });
  expect(saved.statusCode).toBe(200);
  const need = { '1': 1, '2': 1, '3': 1 };
  await addPosition('vc1', { cell: 'Cell 1', label: 'VC-01', machineId: M_FREE, required: need });
  await addPosition('vc2', { cell: 'Cell 1', label: 'VC-02', machineId: M_USED, required: need });
  await addPosition('crew', {
    cell: 'Maintenance',
    label: 'Breakdown crew',
    team: 'maintenance',
    category: 'support',
    required: need,
  });
}, 240_000);

afterAll(async () => {
  await f?.stop();
});

describe('who may use the planner', () => {
  it('lets a supervisor, a head, the plant head and an admin see the board, and nobody on the floor', async () => {
    for (const role of ['supervisor', 'head', 'plant_head', 'admin'])
      expect((await f.call('GET', `${P}/board`, f.tokens[role]!)).statusCode).toBe(200);
    for (const role of ['operator', 'technician', 'board'])
      expect((await f.call('GET', `${P}/board`, f.tokens[role]!)).statusCode).toBe(403);
  });

  it('says in the board what this login may do', async () => {
    expect((await board()).may).toEqual({ edit: true, approve: false, settings: false });
    expect((await board(f.tokens.plant_head!)).may).toEqual({
      edit: false,
      approve: true,
      settings: false,
    });
    expect((await board(f.tokens['shared-head']!)).may).toEqual({
      edit: false,
      approve: false,
      settings: false,
    });
  });

  it('refuses a change from the plant head and from a shared login, and settings from a supervisor', async () => {
    expect((await change([place('op1', 'vc1')], {}, f.tokens.plant_head!)).statusCode).toBe(403);
    expect((await change([place('op1', 'vc1')], {}, f.tokens['shared-head']!)).statusCode).toBe(
      403,
    );
    const settings = await f.call('PUT', `${P}/settings`, f.tokens.supervisor!, { rules: RULES });
    expect(settings.statusCode).toBe(403);
    const made = await f.call('POST', `${P}/positions`, f.tokens.supervisor!, {
      cell: 'X',
      label: 'Y',
      required: {},
    });
    expect(made.statusCode).toBe(403);
  });

  it('keeps one plant out of the other', async () => {
    const other = await board(f.tokens['b-admin']!);
    expect(other.positions).toEqual([]);
    expect(other.people.map((p) => p.id)).not.toContain(person.op1);
    const patch = await f.call('PATCH', `${P}/positions/${position.vc1}`, f.tokens['b-admin']!, {
      label: 'Mine',
    });
    expect(patch.statusCode).toBe(404);
    const steal = await change([place('op1', 'vc1')], {}, f.tokens['b-admin']!);
    expect(steal.statusCode).toBe(200);
    expect(steal.json().refusals[0].problem).toBe('unknown_position');
  });
});

describe('changing the board', () => {
  it('places people, and the board shows them with a new fingerprint', async () => {
    const before = await board();
    const res = await change([place('op1', 'vc1'), place('op2', 'vc2')], {
      expect: before.fingerprint,
    });
    expect(res.statusCode).toBe(200);
    const reply: PlannerChangesReply = res.json();
    const after = await board();
    expect(reply.applied && reply.fingerprint).toBe(after.fingerprint);
    expect(after.fingerprint).not.toBe(before.fingerprint);
    expect(after.placements).toEqual([
      { positionId: position.vc1, shiftCode: '1', personId: person.op1, hours: null },
      { positionId: position.vc2, shiftCode: '1', personId: person.op2, hours: null },
    ]);
  });

  it('refuses a double booking whole, naming it, and writes nothing', async () => {
    const before = await board();
    const res = await change([place('fitter', 'crew'), place('op1', 'vc2')]);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      applied: false,
      refusals: [{ problem: 'double_booked', at: -1, personId: person.op1 }],
    });
    expect((await board()).placements).toEqual(before.placements);
  });

  it('is refused by the database too, for anything that writes around the command', async () => {
    await expect(
      f.admin.query(
        `INSERT INTO placement (tenant_id, position_id, shift_code, person_id) VALUES ($1, $2, '1', $3)`,
        [A, position.vc2, person.op1],
      ),
    ).rejects.toMatchObject({ code: '23P01', constraint: 'placement_no_double_booking' });
  });

  it('lets a person who agreed to two machines stand on two positions in one shift', async () => {
    const res = await change([place('both', 'vc1', '2'), place('both', 'vc2', '2')]);
    expect(res.statusCode).toBe(200);
  });

  it('will not take that agreement back while the person still stands on two', async () => {
    const res = await f.call('PATCH', `${P}/people/${person.both}`, f.tokens.supervisor!, {
      twoMachines: 'no',
    });
    expect(res.statusCode).toBe(409);
    expect((await board()).people.find((p) => p.id === person.both)?.twoMachines).toBe('long');
  });

  it('refuses an edit made against a board that has changed since', async () => {
    const res = await change([place('fitter', 'crew')], { expect: 'stale' });
    expect(res.statusCode).toBe(200);
    expect(res.json().refusals).toEqual([{ problem: 'board_changed', at: -1 }]);
  });

  it('undoes a change with the changes the reply carries, and an undo cannot land on a newer board', async () => {
    const before = await board();
    const done: PlannerChangesReply = (
      await change([place('fitter', 'crew', '1', 12), { ...place('op2', 'vc2'), op: 'remove' }])
    ).json();
    if (!done.applied) throw new Error('not applied');
    expect((await board()).fingerprint).toBe(done.fingerprint);
    const undo = await change(done.undo.changes, { expect: done.undo.expect, reason: 'undo' });
    expect(undo.statusCode).toBe(200);
    const back = await board();
    expect(back.fingerprint).toBe(before.fingerprint);
    expect(back.placements).toEqual(before.placements);
    const again = await change(done.undo.changes, { expect: done.undo.expect, reason: 'undo' });
    expect(again.json().refusals).toEqual([{ problem: 'board_changed', at: -1 }]);
  });

  it('leaves one audit line per change, with counts and no names', async () => {
    const rows = await f.admin.query(
      `SELECT action, after FROM audit_log WHERE tenant_id = $1 AND action LIKE 'roster.%' ORDER BY at`,
      [A],
    );
    const actions = rows.rows.map((r) => r.action);
    expect(actions.filter((a) => a === 'roster.edit')).toHaveLength(3);
    expect(actions.filter((a) => a === 'roster.undo')).toHaveLength(1);
    expect(rows.rows.find((r) => r.action === 'roster.undo')!.after).toMatchObject({
      added: 1,
      removed: 1,
    });
    expect(JSON.stringify(rows.rows)).not.toContain('Planner Operator');
  });
});

describe('a maintenance crew on the same board', () => {
  it('warns when planned overtime passes the limit agreed for maintenance', async () => {
    expect((await change([place('fitter', 'crew', '1', 12)])).statusCode).toBe(200);
    const b = await board();
    const rules = { daysPerWeek: b.rules.daysPerWeek, weeklyLimit: b.rules.weeklyOvertimeLimit };
    const warning = rosterChecks(asBoard(b), rules).find((c) => c.type === 'overtime_over_limit');
    // 12 hours a day is 4 over the standard shift; over 6 days that is 24, and the plant agreed 12.
    expect(warning).toMatchObject({
      severity: 'warning',
      personId: person.fitter,
      value: 24,
      limit: 12,
    });
  });

  it('does not warn a production operator on the same long shift: no limit is agreed there', async () => {
    const b = await board();
    await change([
      { op: 'hours', personId: person.op1, positionId: position.vc1, shiftCode: '1', hours: 12 },
    ]);
    const after = await board();
    const rules = { daysPerWeek: b.rules.daysPerWeek, weeklyLimit: b.rules.weeklyOvertimeLimit };
    const warned = rosterChecks(asBoard(after), rules).filter(
      (c) => c.type === 'overtime_over_limit',
    );
    expect(warned.map((c) => c.personId)).toEqual([person.fitter]);
  });
});

describe('saved plans', () => {
  let first: PlannerPlan;
  let second: PlannerPlan;

  it('saves the board with its totals, and only an approver may save it as approved', async () => {
    const res = await f.call('POST', `${P}/plans`, f.tokens.supervisor!, { name: 'Week 51' });
    expect(res.statusCode).toBe(201);
    first = res.json();
    expect(first).toMatchObject({
      name: 'Week 51',
      takenBy: 'plant-a supervisor',
      approvedAt: null,
      lockedAt: null,
    });
    expect(first.summary).toMatchObject({ fingerprint: (await board()).fingerprint, people: 4 });
    const refused = await f.call('POST', `${P}/plans`, f.tokens.supervisor!, {
      name: 'Mine',
      approve: true,
    });
    expect(refused.statusCode).toBe(403);
  });

  it('compares two saved plans from their details', async () => {
    await change([{ ...place('op2', 'vc2'), op: 'remove' }, place('op2', 'vc1', '3')]);
    second = (
      await f.call('POST', `${P}/plans`, f.tokens.head!, {
        name: 'Week 52',
        approve: true,
        validFrom: '2026-12-21',
        validTo: '2026-12-27',
      })
    ).json();
    expect(second).toMatchObject({
      approvedBy: 'plant-a head',
      validFrom: '2026-12-21',
      validTo: '2026-12-27',
    });
    const a = (await f.call('GET', `${P}/plans/${second.id}`, f.tokens.supervisor!)).json();
    const b = (await f.call('GET', `${P}/plans/${first.id}`, f.tokens.supervisor!)).json();
    const diff = comparePlans(a.placements, b.placements);
    expect(diff.added).toEqual([
      { positionId: position.vc1, shiftCode: '3', personId: person.op2, hours: null },
    ]);
    expect(diff.removed).toEqual([
      { positionId: position.vc2, shiftCode: '1', personId: person.op2, hours: null },
    ]);
    expect(diff.hoursChanged).toEqual([]);
  });

  it('shows the board as approved until anything changes', async () => {
    expect((await board()).approval).toMatchObject({
      id: second.id,
      name: 'Week 52',
      by: 'plant-a head',
    });
    await change([{ ...place('op2', 'vc1', '3'), op: 'remove' }]);
    expect((await board()).approval).toBeNull();
  });

  it('loads a saved plan back as one change that can be undone', async () => {
    const before = await board();
    const res = await f.call('POST', `${P}/plans/${first.id}/load`, f.tokens.supervisor!);
    expect(res.statusCode).toBe(200);
    const reply: PlannerChangesReply = res.json();
    if (!reply.applied) throw new Error('not applied');
    expect(reply.leftOut).toBe(0);
    expect(reply.fingerprint).toBe(first.summary!.fingerprint);
    await change(reply.undo.changes, { expect: reply.undo.expect, reason: 'undo' });
    expect((await board()).fingerprint).toBe(before.fingerprint);
  });

  it('locks an approved plan for its days: one locked plan per day, and it cannot be removed', async () => {
    const early = await f.call('POST', `${P}/plans/${first.id}/lock`, f.tokens.head!);
    expect(early.statusCode).toBe(409);
    expect(
      (await f.call('POST', `${P}/plans/${second.id}/lock`, f.tokens.supervisor!)).statusCode,
    ).toBe(403);
    const locked = await f.call('POST', `${P}/plans/${second.id}/lock`, f.tokens.plant_head!);
    expect(locked.statusCode).toBe(200);
    expect(locked.json()).toMatchObject({ lockedBy: 'plant-a plant_head' });
    const clash = (
      await f.call('POST', `${P}/plans`, f.tokens.head!, {
        name: 'Clash',
        approve: true,
        validFrom: '2026-12-27',
        validTo: '2026-12-28',
      })
    ).json();
    const second2 = await f.call('POST', `${P}/plans/${clash.id}/lock`, f.tokens.head!);
    expect(second2.statusCode).toBe(409);
    expect(second2.json().error.message).toContain('Week 52');
    expect(
      (await f.call('DELETE', `${P}/plans/${second.id}`, f.tokens.supervisor!)).statusCode,
    ).toBe(409);
    expect(
      (await f.call('DELETE', `${P}/plans/${clash.id}`, f.tokens.supervisor!)).statusCode,
    ).toBe(200);
  });

  it('answers other modules from the locked plan on its days and from the board on other days', async () => {
    // The board no longer has operator two on VC-01 in the third shift; the locked plan of 21 to 27 Dec does.
    const ask = <T>(run: (tx: Parameters<Parameters<typeof withTenant>[2]>[0]) => Promise<T>) =>
      withTenant(f.db.app, A, run);
    const onLocked = await ask((tx) =>
      whoIsOnMachine(tx, A, { machineId: M_FREE, day: '2026-12-22', shiftCode: '3' }),
    );
    expect(onLocked.map((p) => p.personId)).toEqual([person.op2]);
    const onBoard = await ask((tx) =>
      whoIsOnMachine(tx, A, { machineId: M_FREE, day: '2026-12-30', shiftCode: '3' }),
    );
    expect(onBoard).toEqual([]);
    const all = await ask((tx) => whoIsOnMachine(tx, A, { machineId: M_FREE, day: '2026-12-30' }));
    expect(all.map((p) => [p.personId, p.shiftCode, p.hours])).toEqual([
      [person.op1, '1', 12],
      [person.both, '2', null],
    ]);
    const free = await ask((tx) =>
      whoIsFree(tx, A, { day: '2026-12-30', shiftCode: '1', team: 'production' }),
    );
    expect(free).toContain(person.both);
    expect(free).not.toContain(person.op1);
    const days = await ask((tx) =>
      rosterAvailability(tx, A, {
        from: '2026-12-27',
        to: '2026-12-28',
        personIds: [person.op2!, person.fitter!],
      }),
    );
    expect(days).toEqual([
      {
        personId: person.fitter,
        day: '2026-12-27',
        available: true,
        shiftCode: '1',
        minutes: 720,
        reason: null,
      },
      {
        personId: person.op2,
        day: '2026-12-27',
        available: true,
        shiftCode: '3',
        minutes: 510,
        reason: null,
      },
      {
        personId: person.fitter,
        day: '2026-12-28',
        available: true,
        shiftCode: '1',
        minutes: 720,
        reason: null,
      },
      {
        personId: person.op2,
        day: '2026-12-28',
        available: false,
        shiftCode: null,
        minutes: null,
        reason: 'not_rostered',
      },
    ]);
  });

  it('unlocks, and then the plan can be removed', async () => {
    expect(
      (await f.call('POST', `${P}/plans/${second.id}/unlock`, f.tokens.head!)).statusCode,
    ).toBe(200);
    expect(
      (await f.call('DELETE', `${P}/plans/${second.id}`, f.tokens.supervisor!)).statusCode,
    ).toBe(200);
    const left = (await f.call('GET', `${P}/plans`, f.tokens.supervisor!)).json() as PlannerPlan[];
    expect(left.map((p) => p.name)).toEqual(['Week 51']);
  });
});

describe('positions and settings', () => {
  it('takes the people off a position that is switched off, and a loaded plan leaves them out', async () => {
    const res = await f.call('PATCH', `${P}/positions/${position.vc2}`, f.tokens.admin!, {
      active: false,
    });
    expect(res.statusCode).toBe(200);
    const b = await board();
    expect(b.placements.filter((p) => p.positionId === position.vc2)).toEqual([]);
    const plan = (
      (await f.call('GET', `${P}/plans`, f.tokens.supervisor!)).json() as PlannerPlan[]
    )[0]!;
    const loaded = await f.call('POST', `${P}/plans/${plan.id}/load`, f.tokens.supervisor!);
    expect(loaded.json()).toMatchObject({ applied: true, leftOut: 2 });
  });

  it('refuses a position on a machine of another plant or with a shift the plant does not have', async () => {
    const other = await f.call('POST', `${P}/positions`, f.tokens['b-admin']!, {
      cell: 'Cell 9',
      label: 'Theirs',
      machineId: M_FREE,
      required: {},
    });
    expect(other.statusCode).toBe(422);
    const shift = await f.call('PATCH', `${P}/positions/${position.vc1}`, f.tokens.admin!, {
      required: { '9': 1 },
    });
    expect(shift.statusCode).toBe(422);
  });

  it('will not drop a shift that still has people placed', async () => {
    const res = await f.call('PUT', `${P}/settings`, f.tokens.admin!, { shifts: SHIFTS.slice(1) });
    expect(res.statusCode).toBe(409);
    expect((await board()).shifts).toHaveLength(3);
  });

  it('says which machines of a staffed segment have no position; a switched-off position still counts', async () => {
    const added = await f.admin.query(
      "INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, 'VC-03', $2, 'Cell 1') RETURNING id",
      [A, SEG_A],
    );
    const b = await board();
    expect(b.machines.filter((m) => m.needsPosition).map((m) => m.code)).toEqual([
      'VC-01',
      'VC-02',
      'VC-03',
    ]);
    const missing = rosterChecks(asBoard(b)).filter((c) => c.type === 'machine_without_position');
    expect(missing.map((c) => c.machineId)).toEqual([added.rows[0].id]);
  });
});
