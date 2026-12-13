import { randomInt, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { SEGMENT, TENANT, type MachineFixture } from './fixtures.js';

/**
 * A machine of this worker's plant that no other spec raises on, made for one attempt. A stopped report on a machine
 * that already has an open ticket answers 409 "Already reported", so a spec that shares `machineFor('desk')` fails
 * whenever any earlier spec in the worker left a ticket open there; a fresh machine also keeps a retry off the
 * earlier attempt's ticket. The code is `<prefix>-<5 digits>` so a floor search by number finds only it.
 */
export async function freshMachine(prefix: string): Promise<MachineFixture & { digits: string }> {
  const digits = String(randomInt(10_000, 99_999));
  const machine = {
    id: randomUUID(),
    code: `${prefix}-${digits}`,
    category: 'VMC',
    cell: 'Cell-6',
    digits,
  };
  const pool = new Pool({ connectionString: process.env.E2E_ADMIN_DATABASE_URL, max: 1 });
  try {
    await pool.query(
      'INSERT INTO machine (id, tenant_id, code, segment_id, category, cell) VALUES ($1, $2, $3, $4, $5, $6)',
      [machine.id, TENANT.id, machine.code, SEGMENT.id, machine.category, machine.cell],
    );
  } finally {
    await pool.end();
  }
  return machine;
}
