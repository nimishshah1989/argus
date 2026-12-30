import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { COMPUTERS, runWith } from '../src/index.js';
import { ENGINE_DATA } from './answer-key/fixture.js';

type Log = {
  pages: { tables: { rows: string[][]; rowTicketIds: string[] }[] }[];
  extra: { rows: { group?: string }[] };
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
 * Bhaven's video, 30 Dec: the old log kept a band saw and stabilisers beside the CNC machines. Every history row stays
 * in the production log; a row on a machine outside CNC carries that machine's type, so the screen can show it apart.
 */
describe('the Breakdown log names the type of a non-CNC machine in its rows', () => {
  it('sends no type for a CNC machine', () => {
    const { extra } = run(ENGINE_DATA);
    expect(extra.rows.every((row) => row.group === undefined)).toBe(true);
  });

  it("sends a history row's machine type when its machine is not CNC, and keeps the row in the log", () => {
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
    expect(after.pages[0]!.tables[0]!.rows).toHaveLength(before.pages[0]!.tables[0]!.rows.length);
    const marked = after.extra.rows.filter((row) => row.group === 'Conventional');
    expect(marked.length).toBeGreaterThan(0);
    expect(after.extra.rows.filter((row) => row.group !== undefined)).toEqual(marked);
  });
});
