import { describe, expect, it } from 'vitest';
import i18n from 'i18next';
import '../../../i18n/index.js';
import { printedLog } from './live.js';
import { isPlanned, pulseOf, PULSE_DAYS } from './pulse.js';
import { cutPage } from './serve.js';
import { EMPTY_QUERY } from './model.js';
import { workbookLog } from './source.js';
import type { PrintedLog } from './serve.js';

type Spec = [
  srNo: number,
  date: string,
  machine: string,
  hours: string,
  code?: string,
  ticket?: string,
  problem?: string,
];
const row = (
  ...[srNo, date, machine, hours, code = 'E', ticket = 'BD-0001', problem = 'x']: Spec
) => ['👁', String(srNo), ticket, date, '1', machine, problem, 'Person 1', hours, code];

const logOf = (rows: string[][]): PrintedLog => ({
  header: [],
  rows,
  ticketIds: rows.map((r) => r[1]!),
  rowCount: rows.length,
  detail: [],
  codes: [],
});

describe('the log pulse', () => {
  it('counts the last day, the week and the 30-day average, leaving planned work out', () => {
    const pulse = pulseOf(
      logOf([
        row(6, '14-12-2026', 'VC-8', '2'),
        row(5, '14-12-2026', 'HMC-2', '1.5'),
        row(4, '14-12-2026', 'HMC-4', '0', 'PM'),
        row(3, '14-12-2026', 'HMC-4', '0', '—', 'WR-51464', 'PM due: HMC-4 preventive maintenance'),
        row(7, '14-12-2026', 'VC-2', '0.5', 'E', 'WR-0002'),
        row(2, '10-12-2026', 'HMC-2', '—', 'NO DT'),
        row(1, '05-12-2026', 'VC-8', '3'),
      ]),
    )!;
    expect(pulse.last).toEqual({ day: 20261214, count: 3, hours: 4 });
    expect(pulse.week).toEqual({ count: 4, hours: 4 });
    expect(pulse.prevWeek).toEqual({ count: 1, hours: 3 });
    expect(pulse.days).toHaveLength(PULSE_DAYS);
    expect(pulse.days.at(-1)!.day).toBe(20261214);
    expect(pulse.days[0]!.day).toBe(20261115);
    expect(pulse.average.count).toBeCloseTo(5 / PULSE_DAYS);
    // A breakdown raised as general work (WR-) is still a breakdown.
    expect(pulse.hardest.map((h) => h.machine)).toEqual(['VC-8', 'HMC-2', 'VC-2']);
  });

  it('steps across a month end and names no machine that lost no hours', () => {
    const pulse = pulseOf(logOf([row(2, '01-12-2026', 'VC-1', '—', 'NO DT')]))!;
    expect(pulse.days.at(-2)!.day).toBe(20261130);
    expect(pulse.hardest).toEqual([]);
  });

  it('is null for a log of planned work only', () => {
    expect(pulseOf(logOf([row(1, '14-12-2026', 'VC-1', '1', 'PM')]))).toBeNull();
    expect(pulseOf(null)).toBeNull();
  });

  it('reads the 11 November workbook: its last day is the records-to day', () => {
    const pulse = pulseOf(printedLog(workbookLog, i18n.t.bind(i18n)))!;
    expect(pulse.last.day).toBe(20261107);
    expect(pulse.last.count).toBeGreaterThan(0);
  });
});

describe('the log chips', () => {
  const log = printedLog(workbookLog, i18n.t.bind(i18n))!;
  it('split the log into breakdowns and planned work that add up to it', () => {
    const all = cutPage(log, EMPTY_QUERY).matching;
    const stops = cutPage(log, { ...EMPTY_QUERY, kind: 'stops' }).matching;
    const planned = cutPage(log, { ...EMPTY_QUERY, kind: 'planned' }).matching;
    expect(planned).toBeGreaterThan(0);
    expect(stops + planned).toBe(all);
    expect(log.rows.filter(isPlanned)).toHaveLength(planned);
  });
});
