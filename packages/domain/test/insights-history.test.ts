import { describe, expect, it } from 'vitest';
import { analysisFrom } from '../src/insights/common.js';
import { coverage } from '../src/insights/coverage.js';
import { failureModes } from '../src/insights/failure-modes.js';
import { firstFix } from '../src/insights/first-fix.js';
import { pmEffect } from '../src/insights/pm-effect.js';
import { responseHours } from '../src/insights/response-hours.js';
import { daysAgo, input, report, ticket } from './insights-fixture.js';

/** The 2022 to 2025 history: old rows years before the as-of date, with no failure codes and no response time. */
const old = (id: string, date: string, extra: Parameters<typeof report>[1] = {}) =>
  report(id, { date, ticketId: `h-${id}`, ...extra });
const oldTicket = (id: string, date: string) =>
  ticket(`h-${id}`, {
    source: 'history',
    raisedChannel: 'import',
    reportedAt: `${date}T01:30:00Z`,
    closedAt: `${date}T09:30:00Z`,
  });

describe('the analyses read the old history, not only the last year', () => {
  it('starts at the earliest row unless the caller gives a start', () => {
    const reports = [old('a', '2022-03-04'), report('b', { date: daysAgo(5) })];
    expect(analysisFrom(input({ reports }))).toBe('2022-03-04');
    expect(analysisFrom(input({ reports, from: '2025-01-01' }))).toBe('2025-01-01');
  });

  it('counts a repeat failure found in 2023 history', () => {
    const reports = [
      old('a', '2023-05-01', { problem: 'Spindle noise' }),
      old('b', '2023-05-04', { problem: 'Spindle noise' }),
    ];
    const result = firstFix(input({ reports }));
    expect(result.bounces.map((b) => [b.firstReportId, b.repeatReportId, b.days])).toEqual([
      ['a', 'b', 3],
    ]);
  });

  it('names who has fixed what from the old "done by" lists', () => {
    const reports = Array.from({ length: 30 }, (_, i) =>
      old(`r${i}`, `2024-0${(i % 9) + 1}-1${i % 9}`, { doneBy: ['p1'] }),
    );
    const people = [
      { id: 'p1', displayName: 'Tech One', team: 'maintenance' as const, active: true },
    ];
    const result = coverage(input({ reports, people }));
    expect(result.basis.enough).toBe(true);
    expect(result.machines[0]).toMatchObject({ fixes: 30, risk: 'single' });
    expect(result.machines[0]?.fixers.map((f) => [f.name, f.fixes])).toEqual([['Tech One', 30]]);
  });

  it('falls back to the maintenance code where an old row has no failure code', () => {
    const reports = Array.from({ length: 15 }, (_, i) =>
      old(`r${i}`, `2024-02-${String(i + 1).padStart(2, '0')}`, {
        maintCode: 'ATC',
        maintLabel: 'ATC (Automatic Tool Changer)',
      }),
    );
    const tickets = reports.map((r) => oldTicket(r.id, r.date));
    const result = failureModes(input({ reports, tickets }));
    expect(result.coded).toBe(15);
    expect(result.components[0]?.component).toBe('ATC (Automatic Tool Changer)');
  });

  it('never files a live report with no failure code under its maintenance code', () => {
    const reports = [
      report('live', { maintCode: 'ATC', maintLabel: 'ATC (Automatic Tool Changer)' }),
    ];
    expect(failureModes(input({ reports, tickets: [ticket('t-live')] })).coded).toBe(0);
  });

  it('counts an old PM-coded row as a PM job, with no lateness verdict', () => {
    const reports = [old('pm', '2024-06-01', { maintCode: 'PM' }), old('bd', '2024-06-05')];
    const result = pmEffect(input({ reports }));
    expect(result.pmJobs).toBe(1);
    expect(result.afterPm[0]).toMatchObject({ pmTicketId: 'h-pm', days: 4 });
    expect(result.lateMachines).toEqual([]);
  });

  it('never reads a response time from the old history', () => {
    const reports = Array.from({ length: 40 }, (_, i) =>
      old(`r${i}`, `2024-03-${String((i % 28) + 1).padStart(2, '0')}`, { responseMin: 0 }),
    );
    const tickets = reports.map((r) => oldTicket(r.id, r.date));
    expect(responseHours(input({ reports, tickets })).basis.rows).toBe(0);
  });
});
