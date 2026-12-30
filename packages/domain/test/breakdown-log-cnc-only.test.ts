import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { COMPUTERS, runWith } from '../src/index.js';
import { countedLog } from '../src/analytics/rows.js';
import { ENGINE_DATA } from './answer-key/fixture.js';

type Log = {
  pages: { tables: { rowTicketIds: string[] }[] }[];
  extra: { other?: { rowTicketIds: string[]; group: string[] } };
};
type Pages = { byMachine: Record<string, { drill: { breakdowns: string[] } }> };

const figure = <T>(data: typeof ENGINE_DATA, key: string): T =>
  runWith({ [key]: COMPUTERS[key]! } as never, {
    data,
    asOf: '2026-11-11',
    profile: DEFAULT_PROFILE,
  }).figures.find((f) => f.key === key)!.value as unknown as T;

/** One history row's machine moved to Conventional: Bhavin's export wrote such rows into his CNC sheet by section. */
const moved = (() => {
  const ticket = ENGINE_DATA.tickets.find((t) => t.source === 'history')!;
  const report = ENGINE_DATA.reports.find((r) => r.ticketId === ticket.id)!;
  const machineId = report.machineId;
  const data = {
    ...ENGINE_DATA,
    machines: ENGINE_DATA.machines.map((m) =>
      m.id === machineId ? { ...m, segment: 'Conventional' } : m,
    ),
  };
  return { data, machineId, ticketId: ticket.id };
})();

/**
 * ADR 0397 (Bhaven's video, 30 Dec): Bhavin's CNC figures never counted a breakdown on a Conventional, Utility or
 * Process machine, even when his export wrote it into the Breakdown Log sheet. Such a history row leaves the counted
 * log and shows in its own category's log and on its machine's page, so nothing disappears.
 */
describe('history rows on machines outside CNC', () => {
  it('leave the counted log; every other history row stays', () => {
    const before = countedLog(ENGINE_DATA);
    const after = countedLog(moved.data);
    const onMachine = before.filter((row) => row.report.machineId === moved.machineId);
    expect(onMachine.length).toBeGreaterThan(0);
    expect(after).toHaveLength(before.length - onMachine.length);
    expect(after.some((row) => row.report.machineId === moved.machineId)).toBe(false);
  });

  it("show in their category's own log, not the production log", () => {
    const log = figure<Log>(moved.data, 'breakdown-log');
    expect(log.pages[0]!.tables[0]!.rowTicketIds).not.toContain(moved.ticketId);
    const other = log.extra.other!;
    const at = other.rowTicketIds.indexOf(moved.ticketId);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(other.group[at]).toBe('Conventional');
  });

  it("stay on their machine's own page", () => {
    const before = figure<Pages>(ENGINE_DATA, 'machine-page').byMachine[moved.machineId]!;
    const after = figure<Pages>(moved.data, 'machine-page').byMachine[moved.machineId]!;
    expect(after.drill.breakdowns).toEqual(expect.arrayContaining(before.drill.breakdowns));
  });

  it('keep a machine in the Robot segment where it is today (its own decision, ADR 0397 point 4)', () => {
    const data = {
      ...moved.data,
      machines: moved.data.machines.map((m) =>
        m.id === moved.machineId ? { ...m, segment: 'Robot' } : m,
      ),
    };
    expect(countedLog(data)).toHaveLength(countedLog(ENGINE_DATA).length);
  });
});
