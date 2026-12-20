import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixSearchReplySchema } from '@uptimo/shared';
import { withTenant } from '../src/kernel/index.js';
import { plantToday } from '../src/modules/plant/index.js';
import { A, M_FREE, M_USED, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Bhaven's review row 86 (ADR 0202): `GET /analytics/fix-search` is the Desk's Fix Finder. Plant A: VC-01 (`M_FREE`)
 * and VC-02 (`M_USED`), both made Vertical Machining Centers in the CNC segment; past spindle breakdowns on both.
 */

const URL = '/api/v1/analytics/fix-search';

let f: Fixture;
let today: string;
let nextRef = 8300;

/** One closed backfilled breakdown today on one machine, with its problem, what was done and the spare. */
async function seedBreakdown(
  machine: string,
  problem: string,
  action: string,
  spare: string,
): Promise<void> {
  nextRef += 1;
  const at = `${today}T08:00:00+05:30`;
  const ticket = (
    await f.admin.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, closed_at, severity, downtime_min, raised_channel)
       VALUES ($1, $2, 'stopped', 'closed', $3, $4, $5, $5, 'S3', 90, 'backfill') RETURNING id`,
      [A, `BD-${nextRef}`, machine, problem, at],
    )
  ).rows[0].id as string;
  await f.admin.query(
    `INSERT INTO breakdown_report (tenant_id, ticket_id, machine_id, date, shift_code, problem, corrective_action, spare_used, downtime_min, maint_code)
     VALUES ($1, $2, $3, $4, 'DAY', $5, $6, $7, 90, 'BRG')`,
    [A, ticket, machine, today, problem, action, spare],
  );
}

const get = (query: string, token = f.tokens.technician!) => f.call('GET', `${URL}${query}`, token);

beforeAll(async () => {
  f = await startFixture();
  today = await withTenant(f.db.app, A, (tx) => plantToday(tx, A));
  await f.admin.query(
    "UPDATE machine SET category = 'Vertical Machining Center' WHERE tenant_id = $1 AND id = ANY($2)",
    [A, [M_FREE, M_USED]],
  );
  await seedBreakdown(
    M_FREE,
    'Spindle overload alarm',
    'Cleaned the spindle drive fan',
    'Fan filter',
  );
  await seedBreakdown(
    M_USED,
    'Spindle overload during cutting',
    'Replaced spindle belt',
    'Spindle belt',
  );
  await seedBreakdown(M_USED, 'Coolant pump not running', 'Changed the pump motor', 'Pump motor');
}, 180_000);

afterAll(async () => f.stop());

describe('GET /analytics/fix-search', () => {
  it("puts the chosen machine's own fix first, then the same type's", async () => {
    const res = await get(`?q=${encodeURIComponent('spindle overload')}&machineId=${M_FREE}`);
    expect(res.statusCode).toBe(200);
    const reply = fixSearchReplySchema.parse(res.json());
    expect(reply.cases.map((item) => [item.machineCode, item.where])).toEqual([
      ['VC-01', 'this-machine'],
      ['VC-02', 'same-type'],
    ]);
    expect(reply.cases[1]).toMatchObject({
      action: 'Replaced spindle belt',
      spares: 'Spindle belt',
    });
  });

  it("lists a machine's own breakdowns when nothing is typed", async () => {
    const reply = fixSearchReplySchema.parse((await get(`?machineId=${M_USED}`)).json());
    expect(reply.cases).toHaveLength(2);
    expect(reply.cases.every((item) => item.machineCode === 'VC-02')).toBe(true);
  });

  it('answers 422 naming the field for a machine that is not an id', async () => {
    const res = await get('?machineId=VC-01');
    expect(res.statusCode).toBe(422);
    expect(JSON.stringify(res.json())).toContain('machineId');
  });

  it('answers the plant head, who reads the figures but works no tickets', async () => {
    expect((await get('?q=spindle', f.tokens.plant_head!)).statusCode).toBe(200);
  });

  it('refuses a login that neither works tickets nor reads the figures', async () => {
    expect((await get('?q=spindle', f.tokens.operator!)).statusCode).toBe(403);
  });
});
