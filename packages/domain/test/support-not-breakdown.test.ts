import { describe, expect, it } from 'vitest';
import type { EngineData } from '../src/index.js';
import { breakdownLog, sourcedReports } from '../src/analytics/rows.js';
import { ENGINE_DATA } from './answer-key/fixture.js';

/**
 * ADR 0066: a support job (the machine kept running) is no breakdown. Its report stays on the ticket, but no figure
 * reads it: Bhavin's log lists only stopped machines, and Argus now agrees with it on every screen.
 */

function asSupport(data: EngineData, ticketId: string): EngineData {
  const flip = <T extends { id: string }>(ticket: T): T =>
    ticket.id === ticketId ? { ...ticket, kind: 'support' as const } : ticket;
  return { ...data, tickets: data.tickets.map(flip), tasks: data.tasks.map(flip) };
}

describe('a support job is no breakdown', () => {
  const [first] = sourcedReports(ENGINE_DATA);

  it('leaves the support ticket’s report out of every figure’s rows', () => {
    expect(first).toBeDefined();
    const data = asSupport(ENGINE_DATA, first!.ticket.id);
    const rows = sourcedReports(data);
    expect(rows.some((row) => row.report === first!.report)).toBe(false);
    expect(rows).toHaveLength(sourcedReports(ENGINE_DATA).length - 1);
  });

  it('drops it from the breakdown log A1 reads', () => {
    const data = asSupport(ENGINE_DATA, first!.ticket.id);
    expect(breakdownLog(data).some((row) => row.report === first!.report)).toBe(false);
  });

  it('keeps every stopped machine’s report', () => {
    expect(sourcedReports(ENGINE_DATA).every((row) => row.ticket.kind !== 'support')).toBe(true);
    expect(sourcedReports(ENGINE_DATA).length).toBeGreaterThan(0);
  });
});
