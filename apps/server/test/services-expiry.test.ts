import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serviceExpiryReplySchema, type ServiceExpiryLine } from '@uptimo/shared';
import { A, B, M_FREE, M_USED, M_B, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Analytics' Contracts and tests (ADR 0344): every line with its end or due day, its type from `service_type` or an
 * older row's note, the not-renewing flag from either, each line's own reminder, for whoever reads analytics; the
 * other plant's lines never; an operator is refused.
 */

let f: Fixture;
const URL = '/api/v1/services/expiry';
let typed = '';

beforeAll(async () => {
  f = await startFixture();
  const legal = (
    await f.admin.query(
      "INSERT INTO service_type (tenant_id, kind, name, form, months) VALUES ($1, 'legal', 'Pressure vessel test', 'Form 13', 12) RETURNING id",
      [A],
    )
  ).rows[0].id as string;
  typed = (
    await f.admin.query(
      `INSERT INTO asset_register (tenant_id, kind, machine_id, starts_on, due_on, lead_days, service_type_id, vendor)
       VALUES ($1, 'legal', $2, '2026-01-10', '2027-01-10', 30, $3, 'Inspector') RETURNING id`,
      [A, M_USED, legal],
    )
  ).rows[0].id as string;
  await f.admin.query(
    `INSERT INTO asset_register (tenant_id, kind, machine_id, starts_on, ends_on, lead_days, notes)
     VALUES ($1, 'amc', $2, '2026-01-01', '2026-12-31', 15, 'AMC (Comprehensive) · not renewing'),
            ($1, 'legal', $2, '2025-11-01', '2026-11-01', 15, 'Test Of Pressure Vessel · Form No 11'),
            ($1, 'warranty', NULL, NULL, NULL, 0, NULL)`,
    [A, M_FREE],
  );
  await f.admin.query(
    "INSERT INTO asset_register (tenant_id, kind, machine_id, ends_on, notes) VALUES ($1, 'amc', $2, '2026-12-01', 'Theirs')",
    [B, M_B],
  );
}, 180_000);
afterAll(() => f.stop());

describe('GET /api/v1/services/expiry', () => {
  it('gives an analytics reader every line of its own plant, soonest first, undated last', async () => {
    const res = await f.call('GET', URL, f.tokens.plant_head!);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(serviceExpiryReplySchema.safeParse(body).success).toBe(true);
    const lines = body.lines as ServiceExpiryLine[];
    expect(lines.map((l) => l.endsOn)).toEqual(['2026-11-01', '2026-12-31', '2027-01-10', null]);
    expect(lines.some((l) => l.type === 'Theirs')).toBe(false);
    expect((body.machines as { code: string }[]).map((m) => m.code)).toEqual(['VC-01', 'VC-02']);
  });

  it('names the type from the type list, or from an older row note, with its form and flag', async () => {
    const lines = (await f.call('GET', URL, f.tokens.supervisor!)).json()
      .lines as ServiceExpiryLine[];
    expect(lines.find((l) => l.id === typed)).toMatchObject({
      kind: 'legal',
      type: 'Pressure vessel test',
      form: 'Form 13',
      vendor: 'Inspector',
      remindDays: 30,
      notRenewing: false,
    });
    expect(lines.find((l) => l.kind === 'amc')).toMatchObject({
      type: 'AMC (Comprehensive)',
      form: null,
      notRenewing: true,
      remindDays: 15,
    });
    expect(lines.find((l) => l.endsOn === '2026-11-01')).toMatchObject({
      type: 'Test Of Pressure Vessel',
      form: 'Form No 11',
    });
    expect(lines.find((l) => l.kind === 'warranty')).toMatchObject({
      type: 'Warranty',
      machineId: null,
      endsOn: null,
    });
  });

  it('refuses a login that cannot read analytics', async () => {
    const res = await f.call('GET', URL, f.tokens.operator!);
    expect(res.statusCode).toBe(403);
  });
});
