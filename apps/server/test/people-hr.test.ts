import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { HrRow } from '../src/seed/people-hr.js';
import { loadPeople } from '../src/seed/people-hr-load.js';
import { legacyCode } from '../src/seed/legacy-people.js';
import { A, PASSWORD, pw, startPeopleApp, type PeopleApp } from './people-harness.js';

/** ADR 0250: the on-roll list replaces code names; logins are CEPL + employee id, any case. Invented people only. */
let h: PeopleApp;
const START = pw('start');
const ROLL: HrRow[] = [
  {
    empId: '501',
    name: 'ZUBIN KAPADIYA',
    department: 'Maintenance',
    designation: 'Technician - Fitter',
  },
  { empId: '502', name: 'Yamini Joshiyar', department: 'Maintenance', designation: 'Supervisor' },
  { empId: '900', name: 'Omkar Prasadan', department: 'Production', designation: 'Helper' },
];

async function person(name: string, team: string, pending: boolean): Promise<string> {
  return (
    await h.db.admin.query(
      'INSERT INTO person (tenant_id, name, team, pending) VALUES ($1, $2, $3, $4) RETURNING id',
      [A, name, team, pending],
    )
  ).rows[0].id as string;
}

const nameOf = async (id: string): Promise<{ name: string; active: boolean }> =>
  (await h.db.admin.query('SELECT name, active FROM person WHERE id = $1', [id])).rows[0];

let zubin: string;
let zubinPending: string;
let zubinCode: string;
let typo: string;
let cell: string;
let omkarCode: string;

beforeAll(async () => {
  h = await startPeopleApp();
  const hash = (await h.db.admin.query("SELECT password_hash FROM login WHERE username = 'admin'"))
    .rows[0].password_hash as string;
  zubin = await person('Zubin K', 'maintenance', false);
  await h.db.admin.query(
    "INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, 'zubin', $3, 'technician', false)",
    [A, zubin, hash],
  );
  zubinPending = await person('Zubin', 'production', true);
  zubinCode = await person(legacyCode('Zubin Kapadiya'), 'production', true);
  typo = await person('Zubinn', 'production', true);
  omkarCode = await person(legacyCode('Omkar'), 'production', true);
  cell = await person('cell3', 'production', false);
  await h.db.admin.query(
    "INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, 'cell3', $3, 'operator', false)",
    [A, cell, hash],
  );
  await h.db.admin.query(
    "INSERT INTO machine (tenant_id, code, criticality, cell) VALUES ($1, 'M-1', 'A', 'Cell 3')",
    [A],
  );
  const shift = (
    await h.db.admin.query(
      "INSERT INTO shift (tenant_id, code, name, starts_at, ends_at) VALUES ($1, '1', 'First', '07:00', '15:00') RETURNING id",
      [A],
    )
  ).rows[0].id as string;
  for (const p of [zubinPending, zubinCode])
    await h.db.admin.query(
      "INSERT INTO roster_entry (tenant_id, date, shift_id, person_id, level) VALUES ($1, $4::date, $2, $3, 'L1')",
      [A, shift, p, p === zubinPending ? '2026-12-01' : '2026-12-02'],
    );
}, 120_000);

afterAll(async () => h?.stop());

describe('people:hr (ADR 0250)', () => {
  it('a dry run writes nothing and holds a similar-looking name for an answer', async () => {
    const result = await loadPeople(h.db.admin, A, ROLL, { apply: false, operator: 'test' });
    expect(result.applied).toBe(false);
    expect(result.changes.find((c) => c.kind === 'waiting')?.text).toContain('Zubinn');
    expect((await nameOf(zubin)).name).toBe('Zubin K');
    const logins = await h.db.admin.query("SELECT 1 FROM login WHERE username ILIKE 'cepl%'");
    expect(logins.rowCount).toBe(0);
  });

  it('refuses a weak default password before writing', async () => {
    await expect(
      loadPeople(h.db.admin, A, ROLL, { apply: true, operator: 'test', defaultPassword: 'short1' }),
    ).rejects.toThrow(/default password/);
  });

  it('loads the maintenance staff, folds duplicates and codes in, and turns cell phones into shared logins', async () => {
    const result = await loadPeople(h.db.admin, A, ROLL, {
      apply: true,
      operator: 'test',
      answers: { accept: ['501'], reject: [] },
      defaultPassword: START,
      cellPhones: true,
    });
    expect(result.applied).toBe(true);
    expect(await nameOf(zubin)).toEqual({ name: 'Zubin Kapadiya', active: true });
    for (const dup of [zubinPending, zubinCode, typo])
      expect(await nameOf(dup)).toEqual({ name: 'Zubin Kapadiya', active: false });
    const moved = await h.db.admin.query(
      'SELECT count(*)::int AS n FROM roster_entry WHERE person_id = $1',
      [zubin],
    );
    expect(moved.rows[0].n).toBe(2);
    const yamini = await h.db.admin.query(
      "SELECT p.team, p.employee_code, l.role, l.must_change_password FROM login l JOIN person p ON p.id = l.person_id WHERE l.username = 'cepl502'",
    );
    expect(yamini.rows[0]).toEqual({
      team: 'maintenance',
      employee_code: '502',
      role: 'supervisor',
      must_change_password: true,
    });
    // Outside maintenance nobody gets a login; an old-workbook code that fits one roll name gets the name.
    expect(
      await h.db.admin
        .query("SELECT 1 FROM login WHERE username = 'cepl900'")
        .then((r) => r.rowCount),
    ).toBe(0);
    expect((await nameOf(omkarCode)).name).toBe('Omkar Prasadan');
    const phone = await h.db.admin.query(
      "SELECT person_id, shared, cell FROM login WHERE username = 'cell3'",
    );
    expect(phone.rows[0]).toEqual({ person_id: null, shared: true, cell: 'Cell 3' });
    expect(await nameOf(cell)).toEqual({ name: 'Cell 3 floor phone', active: false });
    const lines = await h.db.admin.query(
      "SELECT action, after::text AS after FROM audit_log WHERE action LIKE 'people_hr.%'",
    );
    expect(lines.rowCount).toBeGreaterThan(5);
    expect(lines.rows.map((r) => r.after).join(' ')).not.toMatch(/Zubin|Yamini|Omkar/);
  });

  it('signs in with CEPL + id in any case, with the default password, and must change it first', async () => {
    const res = await h.call('POST', '/api/v1/auth/login', undefined, {
      username: 'CEPL501',
      password: START,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.mustChangePassword).toBe(true);
    const old = await h.call('POST', '/api/v1/auth/login', undefined, {
      username: 'zubin',
      password: PASSWORD,
    });
    expect(old.statusCode).toBe(401);
  });
});

describe('usernames ignore case (ADR 0250)', () => {
  it('signs in whatever the case', async () => {
    await h.signIn('ADMIN');
    await h.signIn('Admin');
  });
});
