import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  POSITION_CATEGORIES,
  ROSTER_RULES_DEFAULT,
  ROSTER_TEAMS,
  planSummarySchema,
  rosterRulesSchema,
} from '../packages/shared/src/work-model.js';

/** The planner's words (ADR 0100) and the CHECKs of migration 0035 are one list written twice; this keeps them one. */
const SQL = readFileSync('packages/db/migrations/0035_roster_rules.sql', 'utf8');

function listAfter(anchor: string): string[] {
  const at = SQL.indexOf(anchor);
  if (at === -1) throw new Error(`0035 has no "${anchor}"`);
  const list = /IN \(([^)]*)\)/.exec(SQL.slice(at))?.[1] ?? '';
  return [...list.matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '');
}

describe('roster contract and migration 0035', () => {
  it('lists the same words as each CHECK', () => {
    expect(listAfter('ADD COLUMN category')).toEqual([...POSITION_CATEGORIES]);
    expect(listAfter('ADD COLUMN team')).toEqual([...ROSTER_TEAMS]);
  });

  it('starts a plant with rules the schema accepts, and no overtime limit', () => {
    expect(rosterRulesSchema.parse(ROSTER_RULES_DEFAULT)).toEqual(ROSTER_RULES_DEFAULT);
    expect(ROSTER_RULES_DEFAULT.weeklyOvertimeLimit).toEqual({
      production: null,
      maintenance: null,
    });
  });

  it('refuses rules with a week of no days, a negative limit or an unknown key', () => {
    const bad = [
      { ...ROSTER_RULES_DEFAULT, daysPerWeek: 0 },
      { ...ROSTER_RULES_DEFAULT, weeklyOvertimeLimit: { production: -1, maintenance: null } },
      { ...ROSTER_RULES_DEFAULT, monthlyLimit: 50 },
    ];
    for (const rules of bad) expect(rosterRulesSchema.safeParse(rules).success).toBe(false);
  });

  it('takes a plan summary keyed by shift code', () => {
    const summary = {
      need: 3344,
      planned: 2112,
      vacant: 1232,
      coveredPercent: 63,
      people: 330,
      fingerprint: '322-0a1b2c3d',
    };
    expect(
      planSummarySchema.safeParse({ ...summary, placedByShift: { '1': 181, '2': 141 } }).success,
    ).toBe(true);
    expect(
      planSummarySchema.safeParse({ ...summary, placedByShift: { 'first shift': 1 } }).success,
    ).toBe(false);
  });
});
