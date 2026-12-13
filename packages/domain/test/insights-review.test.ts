import { describe, expect, it } from 'vitest';
import { changeVerdicts } from '../src/insights/change-verdict.js';
import { dataHealth } from '../src/insights/data-health.js';
import { firstFix } from '../src/insights/first-fix.js';
import { insights } from '../src/insights/index.js';
import { waitsOf } from '../src/insights/waits.js';
import { daysAgo, event, input, machine, report, ticket } from './insights-fixture.js';

describe('repeat failures', () => {
  it('counts a second report on the same day as a repeat', () => {
    const reports = [
      report('a', { date: daysAgo(40), problem: 'Spindle noise' }),
      report('b', { date: daysAgo(40), problem: 'Spindle noise' }),
    ];
    expect(firstFix(input({ reports })).bounces.map((b) => b.days)).toEqual([0]);
  });

  it('falls back to the problem group when only one report names a component', () => {
    const coded = { component: 'Spindle bearing', mode: null, cause: null, action: null };
    const reports = [
      report('a', { date: daysAgo(40), problem: 'Spindle noise', failure: coded }),
      report('b', { date: daysAgo(37), problem: 'Spindle noise' }),
    ];
    expect(firstFix(input({ reports })).bounces).toHaveLength(1);
  });
});

describe('waits', () => {
  it('does not count time the ticket spent cancelled as waiting', () => {
    const events = [
      event('t1', 'pause', '2026-12-01T05:00:00Z', { reason: 'spare' }),
      event('t1', 'cancel', '2026-12-01T06:00:00Z'),
      event('t1', 'restore', '2026-12-01T08:00:00Z'),
      event('t1', 'resume', '2026-12-01T09:00:00Z'),
    ];
    expect(waitsOf(ticket('t1'), events).map((w) => w.minutes)).toEqual([120]);
  });
});

describe('change verdicts', () => {
  it('gives no verdict when there is no machine to compare against', () => {
    const verdicts = changeVerdicts(
      input({
        machines: [machine('m1', { segment: null, make: null, model: null })],
        interventions: [
          {
            id: 'i1',
            machineId: 'm1',
            pmPlanId: null,
            changedOn: daysAgo(120),
            what: 'New coolant',
            control: [],
          },
        ],
      }),
    );
    expect(verdicts[0]).toMatchObject({ ratio: null, verdict: 'no-comparison' });
  });
});

describe('data health', () => {
  it('flags a PM job with no readings when its plan asks for them', () => {
    const plan = {
      id: 'plan1',
      machineId: 'm1',
      title: 'Monthly',
      intervalDays: 30,
      readings: [{ id: 'gap', label: 'Way gap', unit: 'mm' }],
      active: true,
    };
    const pm = ticket('pm1', { raisedChannel: 'pm', closedAt: `${daysAgo(5)}T06:00:00Z` });
    const health = dataHealth(
      input({
        tickets: [pm],
        pmPlans: [plan],
        reports: [report('r', { ticketId: 'pm1', maintCode: 'PM' })],
      }),
    );
    const gap = health.gaps.find((g) => g.key === 'pm-readings');
    expect(gap).toMatchObject({ rows: 1, missing: 1, share: 1 });
  });
});

describe('inbox', () => {
  it('raises no warranty claim from a repair years ago', () => {
    const cover = [
      {
        id: 'w',
        kind: 'warranty' as const,
        machineId: 'm1',
        vendor: 'Maker',
        startsOn: '2020-01-01',
        endsOn: null,
      },
    ];
    const reports = [
      report('old', { date: '2023-03-01', spareUsed: 'Pump', spareCost: 5000, downtimeMin: 120 }),
      report('new', { date: daysAgo(10), spareUsed: 'Pump', spareCost: 5000, downtimeMin: 120 }),
    ];
    const result = insights(input({ cover, reports }), { value: null, hoursPerDay: 16 });
    expect(result.coverClaims.claims.map((c) => c.reportId).sort()).toEqual(['new', 'old']);
    expect(result.inbox.filter((i) => i.kind === 'warranty-claim').map((i) => i.id)).toEqual([
      'warranty-claim:new',
    ]);
  });
});
