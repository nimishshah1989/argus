import { withTenant } from '@uptimo/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findLogin, grantsOf } from '../src/modules/identity/index.js';
import { cancelOldPmJobs, raisePlannedTicket } from '../src/modules/tickets/index.js';
import { A, SEG_A, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * `pnpm pm:cancel-old-jobs` (ADR 0096): the old nightly job's PM jobs are cancelled as an admin through the Desk's own
 * Cancel, keeping their history; a started job or a job that is not PM is left alone. Made-up plant and machines.
 */

let f: Fixture;
const REASON = 'Raised by the old nightly PM job (made-up test).';

async function pmJob(code: string): Promise<{ id: string; ref: string }> {
  const machine = await f.admin.query(
    "INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, 'Cell 1') RETURNING id",
    [A, code, SEG_A],
  );
  return withTenant(f.admin, A, (client) =>
    raisePlannedTicket(client, {
      tenantId: A,
      machineId: machine.rows[0].id as string,
      channel: 'pm',
      problem: 'PM due: Preventive maintenance',
    }),
  );
}

async function actor() {
  const login = await findLogin(f.admin, A, 'plant-a-admin');
  return {
    loginId: login.id as string,
    role: 'admin',
    shared: false,
    personId: login.person_id as string,
    cell: null,
    grants: grantsOf(login),
  };
}

const statusOf = async (ref: string) =>
  (await f.admin.query('SELECT status FROM ticket WHERE tenant_id = $1 AND ref = $2', [A, ref]))
    .rows[0]?.status as string;

beforeAll(async () => {
  f = await startFixture();
}, 180_000);

afterAll(async () => {
  await f?.stop();
});

describe('cancelling the old nightly PM jobs (ADR 0096)', () => {
  it('cancels open PM jobs with the reason, leaves a started one, and a dry run writes nothing', async () => {
    const open = await pmJob('OLD-01');
    const started = await pmJob('OLD-02');
    const go = await f.app.inject({
      method: 'POST',
      url: `/api/v1/tickets/${started.id}/start`,
      headers: {
        host: 'plant-a.localhost',
        'content-type': 'application/json',
        authorization: `Bearer ${f.tokens.technician!}`,
        'idempotency-key': 'old-pm-start',
      },
      payload: {},
    });
    expect(go.statusCode, go.body).toBe(200);
    const refs = [open.ref, started.ref, 'WR-0000000'];
    const who = await actor();

    const dry = await cancelOldPmJobs(f.admin, A, who, { refs, reason: REASON, apply: false });
    expect(dry.map((l) => l.result)).toEqual(['cancelled', 'started', 'not_found']);
    expect(await statusOf(open.ref)).toBe('open');

    await cancelOldPmJobs(f.admin, A, who, { refs, reason: REASON, apply: true });
    expect(await statusOf(open.ref)).toBe('cancelled');
    expect(await statusOf(started.ref)).not.toBe('cancelled');
    const event = (
      await f.admin.query(
        `SELECT e.payload->>'reason' AS reason FROM ticket_event e JOIN ticket t ON t.id = e.ticket_id
          WHERE t.tenant_id = $1 AND t.ref = $2 AND e.type = 'cancel'`,
        [A, open.ref],
      )
    ).rows[0];
    expect(event?.reason).toBe(REASON);
  });
});
