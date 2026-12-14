import { describe, expect, it } from 'vitest';
import { readWorkbook } from '../../../tools/answer-key/xlsx.js';
import { phoneTickets, planCutover, reportLines, type Held } from '../src/seed/cutover-plan.js';
import { writeFixtureWorkbook } from './cutover-fixture.js';

const grids = readWorkbook(writeFixtureWorkbook());
const EMPTY: Held = { machines: [], moves: [], sourceRefs: new Set(), tickets: new Map() };

describe('cutover plan: a phone row the importer cannot place', () => {
  it('leaves out a phone ticket whose row has an unreadable shift, and names it', () => {
    const log = (grids['Breakdown Log'] ?? []).map((row) => [...row]);
    const header = log.find((row) => row.includes('Record ID') && row.includes('Shift')) ?? [];
    const last = log.find((row) => row.includes('BD-0704')) ?? [];
    last[header.indexOf('Shift')] = 'night';
    const plan = planCutover({ ...grids, 'Breakdown Log': log }, EMPTY);
    expect(plan.phone.unreadable).toHaveLength(1);
    expect(plan.phone.add.map((r) => r.ticketNo)).toEqual(['BD-0701', 'BD-0702', 'BD-0703']);
    expect(reportLines(plan)).toContain(
      'phone breakdown rows: 5 rows = 4 tickets; 0 already held; 3 to add; 0 name no machine; ' +
        `1 with an unreadable date or shift (${plan.phone.unreadable[0]})`,
    );
    expect(() => phoneTickets(plan, EMPTY)).not.toThrow();
  });
});
