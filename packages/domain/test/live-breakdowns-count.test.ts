import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { COMPUTERS } from '../src/analytics/computers.js';
import { countedLog, isHistory, sourcedReports } from '../src/analytics/rows.js';
import type { EngineData } from '../src/index.js';
import { ENGINE_DATA } from './answer-key/fixture.js';

/**
 * ADR 0068: every figure counts a breakdown raised in the app, not only A1 (ADR 0064). The answer key's log holds the
 * breakdowns Bhavin's own app raised (`bd_live_`), marked `history` in the fixture. Made live tickets, as they are in
 * production, every figure must read exactly what it reads with them as history. The one `bd_live_` row equal to a
 * history row (which the key counts twice and the log counts once) is left out of both sides, so the only difference
 * is where the rows came from.
 */

const AS_OF = '2026-11-11';
const DUPLICATE = 'bd_live_mvux1lagiwcrh';
const BASE: EngineData = {
  ...ENGINE_DATA,
  reports: ENGINE_DATA.reports.filter((report) => report.id !== DUPLICATE),
};
const LIVE_TICKETS = new Set(
  sourcedReports(BASE)
    .filter((row) => isHistory(row) && row.report.id.startsWith('bd_live_'))
    .map((row) => row.ticket.id),
);
const LIVE: EngineData = {
  ...BASE,
  tickets: BASE.tickets.map((t) => (LIVE_TICKETS.has(t.id) ? { ...t, source: 'live' } : t)),
};
/**
 * The one figure that keeps history only, by its own spec: Shift KPIs' platform column is the legacy rule, which a live
 * close never moves (ticket 48, `shift-kpis.test.ts`); the standard column beside it counts live closes.
 */
const HISTORY_ONLY = new Set(['shift-kpis.compare']);
const run = (id: string, data: EngineData) =>
  JSON.stringify(COMPUTERS[id]!({ data, asOf: AS_OF, profile: DEFAULT_PROFILE }));

describe('every figure counts the app’s own breakdowns (ADR 0068)', () => {
  it('turns 59 of the key’s rows into live tickets', () => {
    expect(LIVE_TICKETS.size).toBe(59);
  });

  it.each(Object.keys(COMPUTERS).filter((id) => !HISTORY_ONLY.has(id)))(
    '%s reads the same whether those rows are history or live',
    (id) => {
      expect(run(id, LIVE)).toBe(run(id, BASE));
    },
  );

  it('the one exception still reads history only', () => {
    for (const id of HISTORY_ONLY) expect(run(id, LIVE)).not.toBe(run(id, BASE));
  });

  it('leaves out a live breakdown on a machine outside production (Bhavin’s "Other BD")', () => {
    const others = sourcedReports(ENGINE_DATA).filter((row) => !isHistory(row));
    expect(others).toHaveLength(7);
    const counted = new Set(countedLog(ENGINE_DATA).map((row) => row.report.id));
    for (const row of others) expect(counted.has(row.report.id)).toBe(false);
    expect(countedLog(ENGINE_DATA)).toHaveLength(
      sourcedReports(ENGINE_DATA).filter(isHistory).length,
    );
  });

  it('a breakdown raised today on a CNC machine adds one to the Dashboard and the log, numbered after the import', () => {
    const template = sourcedReports(LIVE).find(
      (row) => !isHistory(row) && LIVE_TICKETS.has(row.ticket.id),
    )!;
    const ticket = { ...template.ticket, id: 't-raised-today', ref: 'BD-9999' };
    const report = {
      ...template.report,
      id: 'r-raised-today',
      ticketId: ticket.id,
      date: AS_OF,
      srNo: null,
    };
    const raised: EngineData = {
      ...LIVE,
      tickets: [...LIVE.tickets, ticket],
      reports: [...LIVE.reports, report],
    };
    const count = (data: EngineData) =>
      COMPUTERS['dashboard.total-breakdowns']!({ data, asOf: AS_OF, profile: DEFAULT_PROFILE })
        .value;
    expect(count(raised)).toBe((count(LIVE) as number) + 1);

    type Log = { pages: { tables: { rows: string[][]; rowTicketIds: string[] }[] }[] };
    const log = COMPUTERS['breakdown-log']!({ data: raised, asOf: AS_OF, profile: DEFAULT_PROFILE })
      .value as unknown as Log;
    const table = log.pages[0]!.tables[0]!;
    const at = table.rowTicketIds.indexOf(ticket.id);
    expect(at).toBeGreaterThanOrEqual(0);
    const numbers = table.rows.map((row) => Number(row[1]));
    const highestImported = Math.max(
      ...table.rows.filter((_, i) => i !== at).map((row) => Number(row[1])),
    );
    expect(numbers[at]).toBe(highestImported + 1);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it('counts a live report equal to a history row once in the downtime and availability figures', () => {
    const duplicate = ENGINE_DATA.reports.find((report) => report.id === DUPLICATE)!;
    const withDuplicate: EngineData = {
      ...LIVE,
      reports: [...LIVE.reports, duplicate],
      tickets: LIVE.tickets.map((t) =>
        t.id === duplicate.ticketId ? { ...t, source: 'live' } : t,
      ),
    };
    for (const id of [
      'dashboard.total-downtime-hours',
      'dashboard.pm-hours',
      'dashboard.avg-bd-hours-per-machine',
      'dashboard.plant-bd-pct',
      'dashboard.fleet-availability',
      'dashboard.avg-bd-hours-per-day',
    ])
      expect(run(id, withDuplicate), id).toBe(run(id, BASE));
  });
});
