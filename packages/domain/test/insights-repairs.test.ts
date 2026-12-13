import { describe, expect, it } from 'vitest';
import type { FitBlock } from '../src/analytics/reliability.js';
import { changeVerdicts } from '../src/insights/change-verdict.js';
import { coverClaims } from '../src/insights/cover-claims.js';
import { coverage } from '../src/insights/coverage.js';
import { failureModes } from '../src/insights/failure-modes.js';
import { faultOf, firstFix } from '../src/insights/first-fix.js';
import { insights } from '../src/insights/index.js';
import { pmDrift, trendOf } from '../src/insights/pm-drift.js';
import { pmEffect } from '../src/insights/pm-effect.js';
import { adviceFor, lifeAt, patternOf } from '../src/insights/reliability-advice.js';
import { daysAgo, event, input, machine, report, ticket } from './insights-fixture.js';

const spindle = { component: 'Spindle bearing', mode: 'Wear', cause: 'Age', action: 'Replace' };

describe('insight 3: fixed right the first time', () => {
  it('calls a repeat of the same component on the same machine within 7 days a bounce', () => {
    const reports = [
      report('a', { date: daysAgo(40), failure: spindle }),
      report('b', { date: daysAgo(35), failure: spindle, downtimeMin: 120 }),
      report('c', { date: daysAgo(20), machineId: 'm2', failure: spindle }),
    ];
    const result = firstFix(input({ reports }));
    expect(result.bounces).toHaveLength(1);
    expect(result.bounces[0]).toMatchObject({ firstReportId: 'a', repeatReportId: 'b', days: 5 });
    expect(result.bounced7).toBe(1);
    expect(result.fixes7).toBe(3);
    expect(result.heldRate7).toBeCloseTo(0.667, 3);
  });

  it('never matches two vague reports, and counts a fix only once its window has passed', () => {
    const reports = [
      report('a', { date: daysAgo(3), problem: 'xyz' }),
      report('b', { date: daysAgo(2), problem: 'xyz' }),
    ];
    expect(faultOf(reports[0]!)).toBeNull();
    const result = firstFix(input({ reports }));
    expect(result.bounces).toHaveLength(0);
    expect(result.fixes7).toBe(0);
    expect(result.heldRate7).toBeNull();
  });

  it('lists production disputes, newest first', () => {
    const events = [
      event('t1', 'handback_dispute', '2026-12-01T05:00:00Z', { reason: 'Still leaking' }),
      event('t2', 'handback_dispute', '2026-12-05T05:00:00Z', { reason: 'Noise' }),
    ];
    expect(firstFix(input({ events })).disputes.map((d) => d.ticketId)).toEqual(['t2', 't1']);
  });
});

describe('insight 5: plain advice from the reliability fit', () => {
  const fit = (shape: number): FitBlock => ({
    status: 'fitted',
    basis: 'machine',
    category: null,
    ownEvents: 8,
    shape,
    scale: 1000,
    meanHours: 900,
    events: 8,
    completeIntervals: 7,
    censoredHours: 100,
    quartiles: { q25: 1, median: 2, q75: 3 },
    trend: { beta: 1, n: 8, label: 'no_clear_trend' },
  });

  it('bands the shape into early life, random and wear-out', () => {
    expect([0.6, 1, 1.3, 2].map(patternOf)).toEqual(['early-life', 'random', 'random', 'wear-out']);
  });

  it('suggests a PM interval at the B10 life for a wearing machine and compares it with the plan', () => {
    const plans = [
      { id: 'p', machineId: 'm1', title: 'PM', intervalDays: 90, readings: [], active: true },
    ];
    const advice = adviceFor('m1', fit(2), 10, plans)!;
    // B10 = 1000 × (−ln 0.9)^(1/2) ≈ 324.6 hours ≈ 32.5 days at 10 hours a day.
    expect(lifeAt(2, 1000, 0.1)).toBeCloseTo(324.59, 1);
    expect(advice.suggestedPmDays).toBe(32.5);
    expect(advice.meanDays).toBe(90);
    expect(advice.sentence).toContain('PM every 32 days');
    expect(advice.sentence).toContain('its PM plan is every 90 days');
  });

  it('says more PM will not help a machine that fails at random, and nothing without a fit', () => {
    expect(adviceFor('m1', fit(1), 10, [])!.sentence).toContain('Fixed-interval PM will not');
    expect(adviceFor('m1', { status: 'no_basis' }, 10, [])).toBeNull();
  });
});

describe('insight 6: who knows how to fix what', () => {
  const people = [
    { id: 'p1', displayName: 'Tech A', team: 'maintenance' as const, active: true },
    { id: 'p2', displayName: 'Tech B', team: 'maintenance' as const, active: false },
  ];

  it('flags a machine one active person has fixed, and one only a leaver has fixed', () => {
    const reports = [
      ...[1, 2, 3].map((i) => report(`a${i}`, { date: daysAgo(i * 10), doneBy: ['p1'] })),
      ...[1, 2, 3].map((i) =>
        report(`b${i}`, {
          machineId: 'm2',
          date: daysAgo(i * 10),
          doneBy: ['p2'],
          category: 'Hydraulic',
        }),
      ),
    ];
    const result = coverage(input({ reports, people }));
    expect(result.machines.map((m) => [m.label, m.risk])).toEqual([
      ['M2', 'none-active'],
      ['M1', 'single'],
    ]);
    expect(result.categories.find((c) => c.key === 'Hydraulic')!.risk).toBe('none-active');
  });
});

describe('insight 7: did the PM work', () => {
  it('finds a breakdown within 14 days after a PM and the share expected by chance', () => {
    const pm = ticket('pm1', {
      raisedChannel: 'pm',
      closedAt: `${daysAgo(60)}T06:00:00Z`,
      scheduledOn: daysAgo(70),
    });
    const reports = [report('r1', { date: daysAgo(55) })];
    const result = pmEffect(input({ tickets: [pm], reports }));
    expect(result.pmJobs).toBe(1);
    expect(result.afterPm[0]).toMatchObject({ pmTicketId: 'pm1', days: 5 });
    expect(result.observedShare).toBe(1);
    // One breakdown over the 61 plant dates the data covers (the PM's close to today).
    expect(result.expectedShare).toBeCloseTo(1 - Math.exp(-14 / 61), 3);
    expect(result.lateMachines.map((m) => m.code)).toEqual(['M1']);
  });
});

describe('insight 8: failure modes by component and model', () => {
  it('groups coded failures by component and measures the median life between them', () => {
    const reports = [
      report('a', { date: daysAgo(100), failure: spindle }),
      report('b', { date: daysAgo(40), failure: spindle }),
      report('c', { machineId: 'm2', date: daysAgo(30), failure: spindle }),
      report('d', { date: daysAgo(10), failure: { ...spindle, component: 'Coolant pump' } }),
    ];
    const result = failureModes(input({ reports }));
    expect(result.coded).toBe(4);
    expect(result.components[0]).toMatchObject({
      component: 'Spindle bearing',
      failures: 3,
      machines: 2,
      medianLifeDays: 60,
      topMode: 'Wear',
    });
    expect(result.models[0]).toMatchObject({ model: 'Acme VM-1', fleet: 2, affected: 2 });
  });
});

describe('insight 9: PM reading drift', () => {
  const pmReport = (id: string, days: number, value: number) =>
    report(id, { date: daysAgo(days), maintCode: 'PM', readings: { backlash: value } });

  it('flags three steps the same way', () => {
    expect(trendOf([1, 1.1, 1.2, 1.3])).toBe('up');
    expect(trendOf([1, 1.2, 1.1, 1.3])).toBeNull();
    const drift = pmDrift(
      input({ reports: [10, 20, 30, 40].map((d, i) => pmReport(`r${i}`, 50 - d, 0.1 * (i + 1))) }),
    );
    expect(drift.flagged[0]).toMatchObject({ itemId: 'backlash', flag: 'trend', direction: 'up' });
  });

  it('flags a reading outside three standard deviations of its own earlier eight', () => {
    const values = [1, 1.02, 0.98, 1.01, 0.99, 1, 1.02, 0.98, 2];
    const reports = values.map((v, i) => pmReport(`r${i}`, 200 - i * 20, v));
    const drift = pmDrift(input({ reports }));
    expect(drift.flagged[0]).toMatchObject({ flag: 'outside', direction: 'up' });
  });
});

describe('insight 10: did the change work', () => {
  it('waits 60 days, then compares the machine with its same-model group', () => {
    const reports = [
      ...[170, 150, 130, 110, 90].map((d, i) => report(`t${i}`, { date: daysAgo(d) })),
      ...[170, 100, 40].map((d, i) => report(`g${i}`, { machineId: 'm2', date: daysAgo(d) })),
    ];
    const change = { id: 'i1', machineId: 'm1', pmPlanId: null, what: 'Rebuilt', control: [] };
    const early = changeVerdicts(
      input({ reports, interventions: [{ ...change, changedOn: daysAgo(30) }] }),
    );
    expect(early[0]!.verdict).toBe('too-early');
    const late = changeVerdicts(
      input({ reports, interventions: [{ ...change, changedOn: daysAgo(80) }] }),
    );
    expect(late[0]).toMatchObject({ verdict: 'worked', control: { basis: 'model', machines: 1 } });
    expect(late[0]!.target).toMatchObject({ before: 5, after: 0 });
  });
});

describe('insight 11: warranty and AMC money left on the table', () => {
  const cover = [
    {
      id: 'w',
      kind: 'warranty' as const,
      machineId: 'm1',
      vendor: 'Acme',
      startsOn: daysAgo(400),
      endsOn: daysAgo(5),
    },
  ];
  const reports = [
    report('r1', { date: daysAgo(10), spareCost: 5000, spareUsed: 'Servo motor' }),
    report('r2', { date: daysAgo(2), spareCost: 900 }),
  ];

  it('lists costed repairs on a machine under cover that day', () => {
    const claims = coverClaims(input({ reports, cover }));
    expect(claims.claims.map((c) => c.reportId)).toEqual(['r1']);
    expect(claims.totalCost).toBe(5000);
  });

  it('hides the rupees from a reader who may not see money', () => {
    const claims = coverClaims(input({ reports, cover, rupeesPerHour: null }));
    expect(claims.claims[0]!.cost).toBeNull();
    expect(claims.totalCost).toBeNull();
  });
});

describe('the action inbox', () => {
  it('raises only problems, in the ADR 0069 shape, ranked by rupees then hours', () => {
    const reports = [
      report('a', { date: daysAgo(12), failure: spindle }),
      report('b', { date: daysAgo(9), failure: spindle, downtimeMin: 240 }),
      report('w', {
        date: daysAgo(3),
        machineId: 'm3',
        spareCost: 100000,
      }),
    ];
    const cover = [
      {
        id: 'c',
        kind: 'amc' as const,
        machineId: 'm3',
        vendor: 'V',
        startsOn: null,
        endsOn: daysAgo(-30),
      },
    ];
    const result = insights(input({ reports, cover, machines: [machine('m1'), machine('m3')] }), {
      value: null,
      hoursPerDay: 16,
    });
    expect(result.inbox.map((i) => i.kind)).toEqual(['warranty-claim', 'bounce-back']);
    const bounce = result.inbox[1]!;
    expect(bounce).toMatchObject({
      tone: 'loss',
      status: 'open',
      owner: null,
      size: { hoursMonth: 4, rupeesYear: 4 * 12 * 1800 },
      action: { destination: '/desk/' },
    });
    expect(result.reliabilityAdvice).toEqual({});
  });
});
