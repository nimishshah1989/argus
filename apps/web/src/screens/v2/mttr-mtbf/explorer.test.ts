// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { realReply } from '../figures/real-reply.js';
import { realT } from '../printed-page/test-support.js';
import { explorerModel } from './explorer.js';
import { breachesIn, partialMonth } from './fix.js';
import { PRESETS, settle, type Explore } from './model.js';
import { explorerFromKey } from './source.js';

const reply = realReply();
const model = explorerModel(reply, realT)!;
const says = (point: { text: string }[]) => point.map((s) => s.text).join('');

describe('the Breakdown explorer from the engine reply (ADR 0069, S09)', () => {
  it('opens with the plant MTTR and MTBF, and the worst breach as the line behind it', () => {
    expect(says(model.verdict.headline)).toBe(
      'A breakdown takes 2.39 hrs to fix on average, and a machine runs 439.9 hrs between breakdowns.',
    );
    expect(model.verdict.why.map(says)).toEqual([
      '5-10 yrs is getting worse: its MTBF in Oct is past each of the three months before.',
    ]);
  });

  it('cards only what breaches its own trend or the plant by 2×, biggest breakdown hours first, at most three', () => {
    expect(model.fixFirst.map((c) => [c.title, c.size, c.sizeSub])).toEqual([
      [
        '5-10 yrs is failing more often',
        '223.8 h',
        'MTBF in Oct · worst of the 3 months before 273.1 h',
      ],
      ['Cell 1 is slow to repair', '6.15 h', 'MTTR · plant 2.39 h'],
      ['Turnmill is slow to repair', '5.94 h', 'MTTR · plant 2.39 h'],
    ]);
    expect(model.lit).toEqual(['age:5-10 yrs', 'cell:Cell 1', 'category:Turnmill']);
    for (const card of model.fixFirst)
      expect(card.action.href).toMatch(/^\/analytics\/breakdowns\?screen=a3-mttr-mtbf&/);
    expect(model.fixFirst[1]!.action.href).toContain('drawer=cell:Cell%201');
  });

  it('never claims a target: every card names the plant figure or its own last months', () => {
    for (const card of model.fixFirst) expect(card.sizeSub).toMatch(/plant|3 months before/);
    expect(JSON.stringify(model.fixFirst)).not.toMatch(/target/i);
  });

  it('prints the all-normal line instead of cards when nothing breaches', () => {
    const flat = { name: 'A', value: 2, shown: '2', weight: 1 };
    const calm: Explore = {
      rank: {
        'cell.mttr': { items: [flat, { ...flat, name: 'B' }], plant: { value: 2, shown: '2' } },
      },
      month: {},
    };
    expect(breachesIn(calm, '2026-11-30')).toEqual([]);
  });

  it('holds the four merged pages whole under All the numbers, every line a fact, never an alarm', () => {
    const { mttr, bd, cc, shift } = model.numbers;
    expect([mttr?.tables.length, mttr?.charts.length]).toEqual([8, 7]);
    expect([bd?.figures.length, bd?.charts.length]).toEqual([6, 2]);
    expect(cc?.charts.length).toBe(8);
    expect(shift?.sections.map((s) => s.id)).toEqual([
      'shift-kpis.compare',
      'shift-kpis.shift-split',
      'shift-kpis.backlog',
      'shift-kpis.breakdown-map',
    ]);
    const lines = [...Object.values(bd?.takeaways ?? {}), ...Object.values(shift?.takeaways ?? {})];
    expect(lines.filter(Boolean).length).toBeGreaterThan(0);
    for (const line of lines) if (line) expect(line.tone).toBe('neutral');
    expect(shift?.takeaways['shift-kpis.breakdown-map']).toMatchObject({
      text: 'Half of the breakdown hours come from 13 of 125 machines, in 3 of 9 cells.',
      tone: 'neutral',
    });
  });

  it('can draw every merged screen’s preset from the reply', () => {
    for (const preset of Object.values(PRESETS))
      expect(settle(model.explore, preset)).toEqual(preset);
  });

  it('reads the chart only from printed figures: MTTR by cell is the By Cell table, plant 2.39', () => {
    const cells = model.explore.rank['cell.mttr']!;
    expect(cells.plant).toEqual({ value: 2.39, shown: '2.39' });
    expect(cells.items.find((i) => i.name === 'Cell 1')).toMatchObject({
      value: 6.15,
      shown: '6.15',
      weight: 492.21,
    });
    expect(model.explore.rank['shift.mttr']!.items.map((i) => i.name)).not.toContain('PLANT TOTAL');
    expect(model.explore.month['cell.hours']!.rows[0]!.cells[0]).toEqual({
      value: 11.8,
      shown: '11.8 (0.4%)',
    });
    expect(model.explore.rank['category.bd']).toBeUndefined();
  });

  it('is null when the engine computed none of the four pages', () => {
    const none = {
      ...reply,
      figures: reply.figures.map((f) => ({ ...f, status: 'not_computed' as const })),
    };
    expect(explorerModel(none, realT)).toBeNull();
  });

  it('builds in the gallery from the three frozen answers', async () => {
    const frozen = await explorerFromKey();
    expect(frozen?.numbers.shift).toBeNull();
    expect(frozen?.fixFirst.length).toBeGreaterThan(0);
  });
});

describe('the trend rule reads complete months only (Nimish, 13 Dec 2026)', () => {
  it('names the month the records stop in only when they stop before its last day', () => {
    expect(partialMonth('2026-11-11')).toBe('Nov');
    expect(partialMonth('2026-11-30')).toBeNull();
    expect(partialMonth('2024-02-28')).toBe('Feb');
    expect(partialMonth('2024-02-29')).toBeNull();
    expect(partialMonth('2026-12-31')).toBeNull();
  });

  const row = (cells: number[]) => ({
    name: 'Cell 6',
    cells: cells.map((value) => ({ value, shown: String(value) })),
  });
  const explore = (cells: number[]): Explore => ({
    rank: {
      'cell.mttr': {
        items: [{ name: 'Cell 6', value: 3, shown: '3', weight: 10 }],
        plant: { value: 3, shown: '3' },
      },
    },
    month: { 'cell.mttr': { months: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov'], rows: [row(cells)] } },
  });

  it('leaves out a part month: Nov worse than each of the three before, but the records stop on 11 Nov', () => {
    expect(breachesIn(explore([2, 2.5, 2.2, 2.4, 9]), '2026-11-11')).toEqual([]);
  });

  it('counts the same month once the records reach its last day', () => {
    expect(breachesIn(explore([2, 2.5, 2.2, 2.4, 9]), '2026-11-30')).toMatchObject([
      { name: 'Cell 6', reason: 'trend', month: 'Nov', baseline: 2.5 },
    ]);
  });

  it('judges the last complete month instead: Oct against Jul, Aug and Sep while Nov is part-way', () => {
    expect(breachesIn(explore([2, 2.5, 2.2, 4, 1]), '2026-11-11')).toMatchObject([
      { name: 'Cell 6', reason: 'trend', month: 'Oct', baseline: 2.5 },
    ]);
  });

  it('never cards the part month in the engine reply: no card or verdict names Nov', () => {
    expect(JSON.stringify([model.fixFirst, model.verdict.why])).not.toMatch(/\bNov\b/);
  });
});
