import { describe, expect, it } from 'vitest';
import type { PortTx } from '@uptimo/shared';
import '../src/modules/index.js';
import { rosterAvailability } from '../src/modules/pm/ports.js';

/** PM assignment reads the planner's roster once the modules are registered (ADR 0095, ADR 0100). */
describe('the roster wired into PM assignment', () => {
  it('asks the database, where the stand-in for "everyone is free" never does', async () => {
    const tx = {
      query: () => Promise.reject(new Error('asked the planner')),
    } as unknown as PortTx;
    await expect(
      rosterAvailability(tx, 'tenant', { from: '2026-12-28', to: '2026-12-28' }),
    ).rejects.toThrow('asked the planner');
  });
});
