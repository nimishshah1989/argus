import { describe, expect, it } from 'vitest';
import {
  answerKey,
  keyPage,
  missingCells,
  shownCells,
  testT,
} from '../printed-page/test-support.js';
import { FIGURE, manpowerModel } from './adapter.js';

const reply = answerKey('a4-manpower', 'a4-manpower', 41);
const model = manpowerModel(reply, testT)!;
const page = keyPage(reply);
const says = (point: { text: string }[]) => point.map((s) => s.text).join('');

describe('Manpower from the engine reply', () => {
  it('prints the three figures as the engine sent them, and the one chart', () => {
    expect(model.figures.map((f) => [f.label, f.value, f.sub])).toEqual(
      page.kpis.map((k) => [k.label, k.value, k.sub]),
    );
    expect(model.charts).toHaveLength(1);
  });

  it('prints every cell of the five tables, the PM matrix as one table for jobs and one for hours', () => {
    expect(model.tables).toHaveLength(6);
    expect(missingCells(page.tables, shownCells(model.tables))).toEqual([]);
  });

  it('makes each person a chip', () => {
    expect(model.tables[0]!.rows[0]![0]!.chips[0]).toMatchObject({
      kind: 'person',
      label: 'Person 11',
    });
  });

  it('answers in the S10 wireframe’s words with its breach counts (ADR 0072): the load on few hands and the slow repairs', () => {
    // 1 person (Person 11) handled at least twice the team's 1279 ÷ 14 breakdowns a person: 197 of 1279 (15%); 3 people
    // (Person 49, 02, 53) average at least twice the team's 3060.1 h ÷ 1279 a repair. The same counts as the Fix-first cards.
    expect(says(model.verdict.headline)).toBe(
      '1,279 breakdowns handled by 13 people and 1 vendor team. 1 of them did 197 (15%), and repairs by 3 of them take twice the team’s time or more.',
    );
  });

  it('keeps who handled the most breakdowns and who put in the most hours, from the printed table, under Why', () => {
    expect(model.verdict.why.map(says)).toEqual([
      'Person 11 handled the most breakdowns: 197 of 1279 (15.40%).',
      'Person 11 put in the most hours on breakdowns: 469.40 hrs.',
      '14 team members tracked (incl. vendors), 3,060.1 breakdown hours in all.',
    ]);
    expect(model.verdict.why[0]![0]!.entity).toMatchObject({ kind: 'person' });
  });

  it('offers the people types as filter chips on the manpower table', () => {
    expect(model.tables[0]!.chips.map((c) => c.label)).toEqual(['All', 'Team', 'Vendor']);
  });

  it('keeps the category columns the engine cut short, as printed (the full names need the server)', () => {
    expect(model.tables[3]!.header.map((h) => h.label)).toContain('Turning Cen…');
  });

  it('opens the rows behind the whole page from one page control, as v1 linked them, never from a count', () => {
    const counted = {
      ...reply,
      figures: [{ ...reply.figures[0]!, drill: { type: 'ticket' as const, ids: ['a', 'b'] } }],
    };
    expect(manpowerModel(counted, testT)!.drill).toMatchObject({ figure: FIGURE });
    expect(model.drill).toBeUndefined();
    expect(model.figures.every((figure) => !('drill' in figure))).toBe(true);
  });

  it('keeps v1’s Specialization toggle: the engine’s category matrix, and a code form that says it is not computed', () => {
    expect(model.specialization).toEqual({
      table: 'Specialization',
      toggle: 'Specialization view',
      category: 'By Category',
      code: 'By Fault Code',
      notComputed: 'Not computed yet',
    });
    expect(model.tables.map((table) => table.title)).toContain(model.specialization.table);
  });
});
