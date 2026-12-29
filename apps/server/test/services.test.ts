import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serviceTypeReplySchema } from '@uptimo/shared';
import { assetRegisterReplySchema } from '@uptimo/shared/plant-settings';
import { A, B, M_FREE, M_USED, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Settings > Services (ADR 0343, migration 0153): the company's types with their defaults, one line saved for several
 * machines as one contract, a change for all of them or for one, the reminder of a heading written on its lines, and
 * the rails (rights, other plant). Existing register rows keep their values: `asset-registers.test.ts` still passes.
 */

let f: Fixture;
const head = () => f.tokens.head!;
const TYPES = '/api/v1/settings/service-types';
const LINES = '/api/v1/settings/services/lines';
const REMIND = '/api/v1/settings/services/remind';
let amcType = '';
let legalType = '';
let foreignType = '';

beforeAll(async () => {
  f = await startFixture();
  foreignType = (
    await f.admin.query(
      "INSERT INTO service_type (tenant_id, kind, name) VALUES ($1, 'legal', 'Their test') RETURNING id",
      [B],
    )
  ).rows[0].id as string;
}, 180_000);
afterAll(() => f.stop());

async function line(id: string) {
  return (
    await f.admin.query(
      `SELECT kind, machine_id, starts_on::text AS starts_on, ends_on::text AS ends_on, due_on::text AS due_on,
              months, contract_id, lead_days, not_renewing, vendor, service_type_id
         FROM asset_register WHERE id = $1`,
      [id],
    )
  ).rows[0] as Record<string, unknown>;
}

describe('service types', () => {
  it('gives a company the four AMC types on its first read, once', async () => {
    const first = await f.call('GET', TYPES, head());
    expect(first.statusCode, first.body).toBe(200);
    const items = first.json().items as Array<Record<string, unknown>>;
    expect(items.map((t) => t.name)).toEqual([
      'AMC (Comprehensive)',
      'AMC (Non-comprehensive)',
      'Service contract',
      'Extended warranty',
    ]);
    for (const item of items) expect(serviceTypeReplySchema.safeParse(item).success).toBe(true);
    const again = await f.call('GET', TYPES, head());
    expect(again.json().items).toHaveLength(4);
    expect(items.some((t) => t.id === foreignType)).toBe(false);
    amcType = items.find((t) => t.name === 'AMC (Comprehensive)')!.id as string;
  });

  it('adds a legal test with its form and months, and refuses the same name twice', async () => {
    const made = await f.call('POST', TYPES, head(), {
      kind: 'legal',
      name: 'Pressure vessel test',
      form: '13',
      months: '12',
    });
    expect(made.statusCode, made.body).toBe(201);
    expect(made.json()).toMatchObject({ kind: 'legal', form: '13', months: 12, active: true });
    legalType = made.json().id as string;
    const twice = await f.call('POST', TYPES, head(), {
      kind: 'legal',
      name: ' pressure VESSEL test ',
    });
    expect(twice.statusCode).toBe(409);
  });

  it('switches a type off instead of deleting it, and never changes its kind', async () => {
    const off = await f.call('PUT', `${TYPES}/${amcType}`, head(), { active: false });
    expect(off.json().active).toBe(false);
    const on = await f.call('PUT', `${TYPES}/${amcType}`, head(), { active: true });
    expect(on.json().active).toBe(true);
    const kind = await f.call('PUT', `${TYPES}/${amcType}`, head(), { kind: 'legal' });
    expect(kind.statusCode).toBe(422);
  });

  it('is for a login that keeps the settings lists only', async () => {
    const res = await f.call('GET', TYPES, f.tokens.technician!);
    expect(res.statusCode).toBe(403);
    const lines = await f.call('POST', LINES, f.tokens.supervisor!, {});
    expect(lines.statusCode).toBe(403);
  });
});

describe('service lines', () => {
  let shared: string[] = [];

  it('saves one AMC for two machines as one contract, with its end worked out', async () => {
    const res = await f.call('POST', LINES, head(), {
      serviceTypeId: amcType,
      startsOn: '2026-01-01',
      months: 12,
      vendor: 'Machine maker',
      reference: 'AMC-2027-07',
      machineIds: [M_FREE, M_USED],
    });
    expect(res.statusCode, res.body).toBe(201);
    shared = res.json().ids as string[];
    expect(shared).toHaveLength(2);
    const [one, two] = [await line(shared[0]!), await line(shared[1]!)];
    expect(one).toMatchObject({
      kind: 'amc',
      starts_on: '2026-01-01',
      ends_on: '2026-12-31',
      months: 12,
    });
    expect(one.contract_id).toBeTruthy();
    expect(two.contract_id).toBe(one.contract_id);
    expect(new Set([one.machine_id, two.machine_id])).toEqual(new Set([M_FREE, M_USED]));
    expect(one.lead_days).toBe(15);
    const listed = await f.call('GET', '/api/v1/settings/registers', head());
    for (const item of listed.json().items)
      expect(assetRegisterReplySchema.safeParse(item).success).toBe(true);
  });

  it('reads one machine’s lines and the lines sharing its contracts, not the whole plant', async () => {
    const res = await f.call('GET', `/api/v1/settings/registers?machineId=${M_FREE}`, head());
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json().items as { id: string; machineId: string | null }[];
    expect(items.map((i) => i.id)).toEqual(expect.arrayContaining(shared));
    const onContract = new Set(shared);
    for (const item of items)
      expect(item.machineId === M_FREE || onContract.has(item.id)).toBe(true);
    const none = await f.call(
      'GET',
      '/api/v1/settings/registers?machineId=00000000-0000-4000-8000-000000000000',
      head(),
    );
    expect(none.json().items).toEqual([]);
    const bad = await f.call('GET', '/api/v1/settings/registers?machineId=CP-01', head());
    expect(bad.statusCode).toBe(422);
  });

  it('a test falls due again after its months', async () => {
    const res = await f.call('POST', LINES, head(), {
      serviceTypeId: legalType,
      startsOn: '2026-03-05',
      months: 12,
      machineIds: [M_FREE],
    });
    expect(res.statusCode, res.body).toBe(201);
    const row = await line(res.json().ids[0]);
    expect(row).toMatchObject({ kind: 'legal', due_on: '2027-03-05', contract_id: null });
  });

  it('changes every machine on the contract with "all"', async () => {
    const res = await f.call('PATCH', `${LINES}/${shared[0]}`, head(), {
      scope: 'all',
      startsOn: '2027-01-01',
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().ids).toHaveLength(2);
    for (const id of shared) expect((await line(id)).ends_on).toBe('2027-12-31');
  });

  it('changes only one machine with "one", and takes it out of the contract', async () => {
    const res = await f.call('PATCH', `${LINES}/${shared[1]}`, head(), {
      scope: 'one',
      vendor: 'Local vendor',
    });
    expect(res.statusCode, res.body).toBe(200);
    const [kept, left] = [await line(shared[0]!), await line(shared[1]!)];
    expect(left).toMatchObject({ vendor: 'Local vendor', contract_id: null });
    expect(kept.vendor).toBe('Machine maker');
    const audits = await f.admin.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE entity = 'asset_register' AND entity_id = ANY($1::uuid[])",
      [shared],
    );
    expect(audits.rows[0].n).toBeGreaterThanOrEqual(5);
  });

  it('refuses a type of another plant, an unknown machine, and undoes the whole save', async () => {
    const foreign = await f.call('POST', LINES, head(), {
      serviceTypeId: foreignType,
      startsOn: '2026-01-01',
      months: 12,
      machineIds: [M_FREE],
    });
    expect(foreign.statusCode).toBe(422);
    const before = (
      await f.admin.query('SELECT count(*)::int AS n FROM asset_register WHERE tenant_id = $1', [A])
    ).rows[0].n as number;
    const half = await f.call('POST', LINES, head(), {
      serviceTypeId: amcType,
      startsOn: '2026-01-01',
      months: 12,
      machineIds: [M_FREE, '10000000-0000-4000-8000-00000000dead'],
    });
    expect(half.statusCode).toBe(422);
    const after = (
      await f.admin.query('SELECT count(*)::int AS n FROM asset_register WHERE tenant_id = $1', [A])
    ).rows[0].n as number;
    expect(after).toBe(before);
  });
});

describe('reminders', () => {
  it('reads 15 days for every heading until set', async () => {
    const res = await f.call('GET', REMIND, head());
    expect(res.json()).toEqual({ amc: 15, legal: 15, calibration: 15 });
  });

  it('writes a heading’s days on every line under it and audits the change', async () => {
    const res = await f.call('PUT', REMIND, head(), { group: 'amc', days: 30 });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ amc: 30, legal: 15 });
    const leads = await f.admin.query(
      'SELECT kind, lead_days FROM asset_register WHERE tenant_id = $1 AND service_type_id IS NOT NULL',
      [A],
    );
    for (const row of leads.rows) expect(row.lead_days).toBe(row.kind === 'amc' ? 30 : 15);
    const audit = await f.admin.query(
      "SELECT after FROM audit_log WHERE action = 'service.remind'",
    );
    expect(audit.rows[0].after).toMatchObject({ group: 'amc', days: 30 });
  });
});
