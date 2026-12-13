import { describe, expect, it } from 'vitest';
import { dataHealth } from '../src/insights/data-health.js';
import { downtimeSplit, handoverCost, splitOf } from '../src/insights/downtime-split.js';
import { localSlot, responseHours } from '../src/insights/response-hours.js';
import { waitsInsight, waitsOf } from '../src/insights/waits.js';
import { event, input, machine, report, ticket } from './insights-fixture.js';

describe('insight 1: where the downtime went', () => {
  it('splits a ticket into parts that add to its downtime exactly', () => {
    const t = ticket('t1', {
      downtimeMin: 300,
      responseMin: 30,
      waitMin: 120,
      vendorMin: 50,
      handoverWaitMin: 20,
    });
    const split = splitOf(t);
    expect(split).toEqual({ response: 30, waiting: 70, vendor: 50, handover: 20, repair: 130 });
    expect(Object.values(split).reduce((a, b) => a + b, 0)).toBe(300);
  });

  it('scales the waits down when they are more than the downtime, so no hour counts twice', () => {
    const split = splitOf(ticket('t1', { downtimeMin: 60, responseMin: 60, waitMin: 60 }));
    expect(split.repair).toBe(0);
    expect(split.response + split.waiting).toBeCloseTo(60);
  });

  it('leads with spares waiting when it is a fifth or more of the downtime', () => {
    const tickets = Array.from({ length: 10 }, (_, i) =>
      ticket(`t${i}`, { downtimeMin: 100, responseMin: 10, waitMin: 50 }),
    );
    const split = downtimeSplit(input({ tickets }));
    expect(split.basis.enough).toBe(true);
    expect(split.leadingWait).toEqual({ part: 'waiting', share: 0.5 });
    expect(split.plant.totalHours).toBeCloseTo(16.7, 1);
    expect(split.byMachine[0]!.label).toBe('M1');
  });

  it('reads only closed live breakdowns: history rows, PM jobs and open tickets carry no split', () => {
    const tickets = [
      ticket('live', { downtimeMin: 60 }),
      ticket('hist', { downtimeMin: 60, source: 'history' }),
      ticket('pm', { downtimeMin: 60, raisedChannel: 'pm' }),
      ticket('open', { downtimeMin: 60, status: 'working', closedAt: null }),
      ticket('old', { downtimeMin: 60, closedAt: '2026-01-01T05:00:00Z' }),
    ];
    const split = downtimeSplit(input({ tickets }));
    expect(split.ticketIds).toEqual(['live']);
    expect(split.basis.enough).toBe(false);
  });
});

describe('insight 2: hours lost waiting for spares and vendors', () => {
  const t1 = ticket('t1', { machineId: 'm1' });
  const pauses = [
    event('t1', 'pause', '2026-12-01T05:00:00Z', { reason: 'spare' }),
    event('t1', 'resume', '2026-12-01T08:00:00Z'),
    event('t1', 'pause', '2026-12-01T09:00:00Z', { reason: 'vendor', isVendor: true }),
    event('t1', 'close', '2026-12-01T11:00:00Z'),
  ];

  it('times each wait from the pause to the next resume or close', () => {
    expect(waitsOf(t1, pauses).map((w) => [w.reason, w.minutes])).toEqual([
      ['spare', 180],
      ['vendor', 120],
    ]);
  });

  it('names a spare wait by the part used and a vendor wait by the AMC vendor that day', () => {
    const result = waitsInsight(
      input({
        tickets: [t1],
        events: pauses,
        reports: [report('r1', { ticketId: 't1', spareUsed: 'Coolant pump seal' })],
        waitReasons: [
          { code: 'spare', label: 'Waiting for spare', isVendor: false },
          { code: 'vendor', label: 'Vendor visit', isVendor: true },
        ],
        cover: [
          {
            id: 'a1',
            kind: 'amc',
            machineId: 'm1',
            vendor: 'Fixit Services',
            startsOn: '2026-01-01',
            endsOn: '2026-12-31',
          },
        ],
      }),
    );
    expect(result.totalHours).toBe(5);
    expect(result.byPart).toEqual([
      {
        key: 'coolant pump seal',
        label: 'Coolant pump seal',
        waits: 1,
        hours: 3,
        ticketIds: ['t1'],
      },
    ]);
    expect(result.byVendor[0]).toMatchObject({ label: 'Fixit Services', hours: 2 });
    expect(result.byReason.map((r) => [r.label, r.isVendor])).toEqual([
      ['Waiting for spare', false],
      ['Vendor visit', true],
    ]);
  });
});

describe('insight 12: shift handover cost', () => {
  it('compares the median downtime of jobs that crossed a shift with those that did not', () => {
    const tickets = [
      ...Array.from({ length: 5 }, (_, i) =>
        ticket(`x${i}`, { transfers: 1, downtimeMin: 600, handoverWaitMin: 60 }),
      ),
      ticket('s1', { downtimeMin: 120 }),
      ticket('s2', { downtimeMin: 180 }),
    ];
    const cost = handoverCost(input({ tickets }));
    expect(cost.basis.enough).toBe(true);
    expect(cost.medianCrossedHours).toBe(10);
    expect(cost.medianStayedHours).toBe(2.5);
    expect(cost.handoverWaitHours).toBe(5);
  });
});

describe('insight 13: data health', () => {
  it('counts closed breakdowns missing a report, failure codes, wait reasons and PM readings', () => {
    const tickets = Array.from({ length: 10 }, (_, i) => ticket(`t${i}`));
    const reports = tickets.slice(0, 8).map((t, i) =>
      report(`r${i}`, {
        ticketId: t.id,
        failure:
          i < 4
            ? { component: 'Spindle', mode: 'Wear', cause: 'Age', action: 'Replace' }
            : { component: 'Spindle', mode: null, cause: null, action: null },
      }),
    );
    const events = [
      event('t0', 'pause', '2026-12-01T05:00:00Z', { reason: '' }),
      event('t1', 'pause', '2026-12-01T05:00:00Z', { reason: 'spare' }),
    ];
    const health = dataHealth(input({ tickets, reports, events }));
    const byKey = Object.fromEntries(health.gaps.map((g) => [g.key, g]));
    expect(byKey.report).toMatchObject({ rows: 10, missing: 2, share: 0.2 });
    expect(byKey['failure-codes']).toMatchObject({ rows: 8, missing: 4, share: 0.5 });
    expect(byKey['wait-reason']).toMatchObject({ rows: 2, missing: 1 });
    expect(byKey['pm-readings']).toMatchObject({ rows: 0, share: null });
  });
});

describe('insight 4: response time by hour and weekday', () => {
  it('reads the local hour and weekday, midnight included (old rows are kept out by source)', () => {
    // 2026-12-07 is a Monday; 03:30Z is 09:00 in Kolkata, 18:30Z the day before is 00:00.
    expect(localSlot('2026-12-07T03:30:00Z', 'Asia/Kolkata')).toEqual({ hour: 9, weekday: 0 });
    expect(localSlot('2026-12-06T18:30:00Z', 'Asia/Kolkata')).toEqual({ hour: 0, weekday: 0 });
  });

  it('finds the band where response is at least twice the plant median', () => {
    const rows = Array.from({ length: 30 }, (_, i) => {
      const night = i < 6;
      // Night rows at 23:00 local (17:30Z); day rows at 11:00 local (05:30Z).
      const at = `2026-12-0${(i % 7) + 1}T${night ? '17:30' : '05:30'}:00Z`;
      return {
        t: ticket(`t${i}`, { reportedAt: at }),
        r: report(`r${i}`, { ticketId: `t${i}`, responseMin: night ? 60 : 10 }),
      };
    });
    const result = responseHours(
      input({ tickets: rows.map((x) => x.t), reports: rows.map((x) => x.r) }),
    );
    expect(result.basis.enough).toBe(true);
    expect(result.plant.medianMin).toBe(10);
    expect(result.slowest).toEqual({ band: 11, medianMin: 60, times: 6 });
    expect(result.byBand[5]).toEqual({ rows: 24, medianMin: 10 });
  });

  it('keeps PM reports out', () => {
    const result = responseHours(
      input({
        machines: [machine('m1')],
        tickets: [ticket('t-pm')],
        reports: [report('pm', { ticketId: 't-pm', maintCode: 'PM', responseMin: 5 })],
      }),
    );
    expect(result.plant.rows).toBe(0);
  });
});
