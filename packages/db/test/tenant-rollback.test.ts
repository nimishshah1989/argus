import type { Pool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { withTenant } from '../src/tenant.js';

/** A pool whose client answers the role check, then fails the work and, optionally, the ROLLBACK too. */
function fakePool(rollbackFails: boolean) {
  const release = vi.fn();
  const client = {
    query: vi.fn(async (sql: string) => {
      if (sql.startsWith('SELECT current_user'))
        return { rows: [{ name: 'app_api', bypasses: false }] };
      if (sql === 'ROLLBACK' && rollbackFails) throw new Error('connection terminated');
      return { rows: [] };
    }),
    release,
  } as unknown as PoolClient;
  const pool = { connect: vi.fn(async () => client) } as unknown as Pool;
  return { pool, release };
}

const TENANT = '61000000-0000-4000-8000-00000000000a';

describe('withTenant when the work fails', () => {
  it('throws the work’s own error and returns the client to the pool after a clean rollback', async () => {
    const { pool, release } = fakePool(false);
    await expect(
      withTenant(pool, TENANT, async () => {
        throw new Error('the real cause');
      }),
    ).rejects.toThrow('the real cause');
    expect(release).toHaveBeenLastCalledWith(false);
  });

  it('still throws the work’s own error when ROLLBACK fails, and destroys the client', async () => {
    const { pool, release } = fakePool(true);
    await expect(
      withTenant(pool, TENANT, async () => {
        throw new Error('the real cause');
      }),
    ).rejects.toThrow('the real cause');
    expect(release).toHaveBeenLastCalledWith(true);
  });
});
