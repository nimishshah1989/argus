// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import type { Insights } from '@uptimo/domain/insights';
import { fill } from '../../../i18n/fill.js';
import type { Translate } from '../figures/read.js';
import { INSIGHT_KEYS, type InsightBlock } from './block.js';
import { blocksFor, PAGE_INSIGHTS } from './blocks.js';
import { fixtureCodeOf, insightsFixture, thinFixture } from './reply-fixture.js';

const catalogue = en as Record<string, string>;
const t: Translate = (key, values) => {
  const text = catalogue[key];
  if (text === undefined) throw new Error(`missing catalogue key ${key}`);
  return fill(text, values ?? {});
};

const all = (reply: Insights): InsightBlock[] =>
  (Object.keys(PAGE_INSIGHTS) as (keyof typeof PAGE_INSIGHTS)[]).flatMap((page) =>
    blocksFor(page, reply, fixtureCodeOf, t),
  );
const one = (reply: Insights, key: InsightBlock['key']) => {
  const found = all(reply).find((b) => b.key === key);
  if (!found) throw new Error(`no block ${key}`);
  return found;
};
const findingOf = (reply: Insights, key: InsightBlock['key']) => {
  const block = one(reply, key);
  if (block.state !== 'finding') throw new Error(`${key} is ${block.state}`);
  return block;
};
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

describe('insight blocks on the question pages (ADR 0077)', () => {
  it('places each of the thirteen insights on exactly one page, in the approved order', () => {
    expect(PAGE_INSIGHTS).toEqual({
      explorer: [
        'downtime-split',
        'waits',
        'first-fix',
        'response-hours',
        'failure-modes',
        'handover',
      ],
      register: ['reliability-advice', 'changes', 'cover-claims', 'pm-drift'],
      manpower: ['coverage', 'pm-effect'],
      checklist: ['data-health'],
    });
    expect(Object.values(PAGE_INSIGHTS).flat().sort()).toEqual([...INSIGHT_KEYS].sort());
  });

  it('gives every insight a finding title, one sentence and rows when the records say something', () => {
    for (const block of all(insightsFixture)) {
      expect(block.state, block.key).toBe('finding');
      if (block.state !== 'finding') continue;
      expect(block.title).not.toMatch(/\{|\}/);
      expect(block.sentence).not.toMatch(/\{|\}/);
      expect(block.table.rows.length, block.key).toBeGreaterThan(0);
      for (const row of block.table.rows) expect(row).toHaveLength(block.table.header.length);
    }
  });

  it('states the finding in the title with the counted numbers', () => {
    expect(findingOf(insightsFixture, 'downtime-split').title).toBe(
      'Waiting for spares or approval: 27% of the downtime',
    );
    expect(findingOf(insightsFixture, 'first-fix').title).toBe(
      '88% of fixes held 30 days; 13 came back',
    );
    expect(findingOf(insightsFixture, 'response-hours').title).toBe(
      'Breakdowns reported 02:00–04:00 wait 2.6× longer for a technician',
    );
    expect(findingOf(insightsFixture, 'handover').title).toBe(
      'Breakdowns handed over between shifts took 6.5 hours against 2.5',
    );
    expect(findingOf(insightsFixture, 'changes').title).toBe('1 of 2 recorded changes worked');
    expect(findingOf(insightsFixture, 'data-health').title).toBe(
      '19% of failure codes on closed breakdowns is missing',
    );
  });

  it('prints one grey line, never a number it did not count, when the records are too thin', () => {
    for (const block of all(thinFixture)) {
      expect(block.state, block.key).not.toBe('finding');
      if (block.state === 'finding') continue;
      expect(block.line).not.toMatch(/\{|\}/);
    }
    const waits = one(thinFixture, 'waits');
    expect(waits).toEqual({
      key: 'waits',
      state: 'thin',
      line: 'Waits for spares and vendors: too few records to judge yet (3 of the 10 needed).',
    });
  });

  it('says plainly when an insight has nothing to say', () => {
    const quietReply: Insights = {
      ...insightsFixture,
      firstFix: { ...insightsFixture.firstFix, bounces: [] },
      pmDrift: { ...insightsFixture.pmDrift, flagged: [], series: [] },
      responseHours: { ...insightsFixture.responseHours, slowest: null },
    };
    expect(one(quietReply, 'first-fix')).toMatchObject({
      state: 'quiet',
      line: 'Fixes that held: all 110 fixes held 30 days.',
    });
    expect(one(quietReply, 'pm-drift')).toMatchObject({ state: 'quiet' });
    expect(one(quietReply, 'response-hours')).toMatchObject({
      state: 'quiet',
      line: 'Response time by hour and weekday: response is about 24 min whatever the hour.',
    });
  });

  it('never puts an engine id on the screen: machines are their codes, unknown machines are left out', () => {
    for (const block of all(insightsFixture)) {
      if (block.state !== 'finding') continue;
      for (const cell of block.table.rows.flat()) {
        expect(cell.text, block.key).not.toMatch(UUID);
        expect(cell.chip?.id ?? '', block.key).not.toMatch(UUID);
      }
    }
    const advice = findingOf(insightsFixture, 'reliability-advice');
    expect(advice.table.rows.map((row) => row[0]?.chip?.id)).toEqual(['HMC-7', 'VMC-3', 'TC-12']);
    expect(advice.title).toBe(
      'Of 3 machines fitted, 1 wear out, 1 fail at random and 1 fail soon after repair',
    );
  });

  it('lists who knows a gap machine by name only, in the order the server sends the gap rows', () => {
    const coverage = findingOf(insightsFixture, 'coverage');
    expect(coverage.table.header.map((h) => h.label)).toEqual([
      'What',
      'Kind',
      'Fixes',
      'Active people who have fixed it',
      'Gap',
    ]);
    // TC-12 has two people, so it is not a gap; only gaps are listed.
    expect(coverage.table.rows.map((row) => row[0]?.text)).toEqual(['HMC-7', 'GR-2', 'Grinder']);
    expect(coverage.table.rows[0]?.[3]?.chips?.map((c) => c.label)).toEqual(['Person 11']);
    expect(coverage.table.rows[1]?.[3]?.text).toBe('—');
  });

  it('shows rupees only when the server sent them (money roles)', () => {
    const money = findingOf(insightsFixture, 'cover-claims');
    expect(money.sentence).toBe('Spares worth ₹ 84,000 can be claimed. Vendors to claim from: 1.');
    expect(money.table.header.at(-1)?.label).toBe('Spare cost');
    const withheld: Insights = {
      ...insightsFixture,
      coverClaims: {
        ...insightsFixture.coverClaims,
        totalCost: null,
        claims: insightsFixture.coverClaims.claims.map((c) => ({ ...c, cost: null })),
        byVendor: [{ vendor: 'Vendor A', claims: 1, cost: null }],
      },
    };
    const plain = findingOf(withheld, 'cover-claims');
    expect(plain.sentence).toBe('Vendors to claim from: 1.');
    expect(plain.table.header.map((h) => h.label)).not.toContain('Spare cost');
    expect(JSON.stringify(plain)).not.toContain('₹');
  });
});
