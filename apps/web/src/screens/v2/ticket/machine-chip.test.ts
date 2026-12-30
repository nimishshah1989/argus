import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { realT } from '../printed-page/test-support.js';
import { fixtureInput } from './fixture.js';
import { ticketModel } from './adapter.js';

// 30 Dec: after "Machine running again" the ticket page kept its red "Stopped" chip while the Desk row and the Live
// board said Running. The chip shows how the machine is now.
describe('ticket machine chip', () => {
  const ids = (patch: Parameters<typeof fixtureInput>[0]) =>
    ticketModel(fixtureInput(patch), realT).chips.map((c) => `${c.group}.${c.id}`);

  it('says Stopped while the machine is down', () => {
    expect(ids({ kind: 'stopped', machineRunningAt: null })).toContain('ticket.stopped');
  });

  it('says Running once the machine is marked running again', () => {
    const chips = ids({ kind: 'stopped', machineRunningAt: '2026-11-24T05:30:00.000Z' });
    expect(chips).toContain('ticket.running');
    expect(chips).not.toContain('ticket.stopped');
  });

  it('keeps Support for a support call', () => {
    expect(ids({ kind: 'support', machineRunningAt: null })).toContain('ticket.support');
  });
});
