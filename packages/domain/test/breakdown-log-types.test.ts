import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { COMPUTERS, runWith } from '../src/index.js';
import { ENGINE_DATA } from './answer-key/fixture.js';

type Log = {
  pages: { tables: { rows: string[][]; rowTicketIds: string[] }[] }[];
  extra: { rows: { group?: string }[]; other?: { rows: string[][]; group: string[] } };
};

const run = (data: typeof ENGINE_DATA): Log => {
  const result = runWith({ 'breakdown-log': COMPUTERS['breakdown-log']! } as never, {
    data,
    asOf: '2026-11-11',
    profile: DEFAULT_PROFILE,
  });
  return result.figures.find((f) => f.key === 'breakdown-log')!.value as unknown as Log;
};

/**
 * Bhaven's video, 30 Dec: the old log kept a band saw and stabilisers beside the CNC machines. A history row on a
 * machine outside CNC leaves the production log for the other machines' log, under that machine's type (ADR 0397);
 * nothing is lost between the two.
 */
describe('the Breakdown log names the type of a non-CNC machine in its rows', () => {
  it('sends no type for a CNC machine', () => {
    const { extra } = run(ENGINE_DATA);
    expect(extra.rows.every((row) => row.group === undefined)).toBe(true);
  });

  it('moves a history row on a machine outside CNC to the other log under its type, losing none', () => {
    const before = run(ENGINE_DATA);
    const at = 0;
    const reportOf = (log: Log) => log.pages[0]!.tables[0]!.rowTicketIds[at];
    const id = reportOf(before);
    const report = ENGINE_DATA.reports.find((r) => r.id === id || r.ticketId === id)!;
    const data = {
      ...ENGINE_DATA,
      machines: ENGINE_DATA.machines.map((m) =>
        m.id === report.machineId ? { ...m, segment: 'Conventional' } : m,
      ),
    };
    const after = run(data);
    const conventional = (log: Log) =>
      (log.extra.other?.group ?? []).filter((group) => group === 'Conventional').length;
    const moved = conventional(after) - conventional(before);
    expect(moved).toBeGreaterThan(0);
    expect(after.pages[0]!.tables[0]!.rows.length + moved).toBe(
      before.pages[0]!.tables[0]!.rows.length,
    );
    expect(after.pages[0]!.tables[0]!.rowTicketIds).not.toContain(id);
  });
});
