import { describe, expect, it } from 'vitest';
import { coveredPercent, planMetrics, smartPlan, type PlanMetrics } from '../src/roster/index.js';
import { BOARD, EXPECTED, linesOf, type ExpectedMetrics } from './roster-fixture.js';

const OPTIONS = {
  base: { longPairs: false, twoMachines: false },
  '12': { longPairs: true, twoMachines: false },
  '2M': { longPairs: false, twoMachines: true },
  '122M': { longPairs: true, twoMachines: true },
} as const;

/** Our totals in the words of his "Board now vs smart plan" table. */
function shown(m: PlanMetrics): ExpectedMetrics {
  return {
    need: m.hours.need,
    planned: m.hours.planned,
    vacant: m.hours.vacant,
    covered: m.hours.covered,
    percent: coveredPercent(m.hours),
    people: m.people,
    peopleLastShift: m.peopleLastShift,
    stretches: m.stretches,
    beyondAgreed: m.beyondAgreed,
    twoMachineShifts: m.twoMachineShifts,
    otherGroup: m.otherGroup,
    available: m.available,
    hoursPerPerson: Math.round(m.hoursPerPerson * 1e4) / 1e4,
    vacantPositions: m.vacantPositions,
    byCell: m.byCell,
  };
}

describe('the board as his file loads it', () => {
  it('has his 219 positions and 363 people', () => {
    expect(BOARD.positions).toHaveLength(EXPECTED.counts.slots);
    expect(BOARD.positions).toHaveLength(219);
    expect(BOARD.people).toHaveLength(363);
  });

  it('covers 63% of the machine hours, with every total of his table', () => {
    const m = planMetrics(BOARD);
    expect(coveredPercent(m.hours)).toBe(63);
    expect(shown(m)).toEqual(EXPECTED.metrics.now);
  });
});

describe('smart plan', () => {
  it.each(Object.keys(OPTIONS) as (keyof typeof OPTIONS)[])(
    'places the same people as his plan with options %s',
    (key) => {
      const plan = smartPlan(BOARD, OPTIONS[key]);
      expect(linesOf(plan.placements)).toEqual(EXPECTED.plans[key]!.placements);
      expect(plan.surplus.map((s) => s.personId)).toEqual(EXPECTED.plans[key]!.surplus);
      expect(shown(planMetrics(BOARD, plan.placements))).toEqual(EXPECTED.metrics[key]);
    },
  );

  it('reaches 71% with 12h pairs and two machines', () => {
    const plan = smartPlan(BOARD, OPTIONS['122M']);
    expect(coveredPercent(planMetrics(BOARD, plan.placements).hours)).toBe(71);
  });

  it('never plans a person beyond the hours they agreed to, or outside their machine group', () => {
    const m = planMetrics(BOARD, smartPlan(BOARD, OPTIONS['122M']).placements);
    expect(m.beyondAgreed).toBe(0);
    expect(m.otherGroup).toBe(0);
  });

  it('leaves the board it was given untouched', () => {
    const before = linesOf(BOARD.placements);
    smartPlan(BOARD, OPTIONS['122M']);
    expect(linesOf(BOARD.placements)).toEqual(before);
  });
});
