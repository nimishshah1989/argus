import { describe, expect, it } from 'vitest';
import { byStake, inboxItemSchema, pageSlotsSchema, type InboxItem } from '../src/issues-first.js';

const item = (id: string, rupeesYear: number | null, hoursMonth: number | null): InboxItem => ({
  id,
  kind: 'decision',
  tone: 'loss',
  entities: [{ kind: 'machine', id: 'TC-4' }],
  title: 'Overhaul or replace the turning centre',
  why: 'Health 4.1 / 10',
  size: { hoursMonth, rupeesYear },
  action: { label: 'Assign', to: '/analytics/today' },
  owner: null,
  status: 'open',
  source: 'decide.overhaul',
});

const card = {
  tag: 'Slow repairs',
  tone: 'loss',
  title: 'Cell 1 repairs take longest',
  size: '6.15 h',
  sizeSub: 'MTTR · plant 2.39 h',
  why: 'Every other cell is under 3.3 h.',
  entities: [{ kind: 'cell', id: 'Cell 1' }],
  action: { label: 'See the longest repairs', to: '/analytics/breakdowns' },
  breach: 'MTTR over the cell target',
} as const;

describe('issues-first contract (ADR 0072)', () => {
  it('takes a well-formed inbox item and refuses an unknown kind', () => {
    expect(inboxItemSchema.parse(item('a', 1, 1)).kind).toBe('decision');
    expect(() => inboxItemSchema.parse({ ...item('a', 1, 1), kind: 'other' })).toThrow();
  });

  it('ranks by rupees a year, then hours a month, unknown sizes last', () => {
    const list = [
      item('c', null, 9),
      item('z', 100, 1),
      item('a', 100, 1),
      item('b', 100, 5),
      item('d', null, null),
    ];
    expect(list.sort(byStake).map((x) => x.id)).toEqual(['b', 'a', 'z', 'c', 'd']);
  });

  it('allows at most three Fix-first cards, each naming its breach', () => {
    const slots = (n: number) => ({
      verdict: { text: 'A breakdown takes 2.39 h to fix.', tone: null },
      fixFirst: Array.from({ length: n }, () => card),
      explore: null,
      allNumbers: ['By cell'],
    });
    expect(pageSlotsSchema.parse(slots(3)).fixFirst).toHaveLength(3);
    expect(pageSlotsSchema.parse(slots(0)).fixFirst).toHaveLength(0);
    expect(() => pageSlotsSchema.parse(slots(4))).toThrow();
    expect(() =>
      pageSlotsSchema.parse({ ...slots(1), fixFirst: [{ ...card, breach: '' }] }),
    ).toThrow();
  });

  it('keeps the chart default among its own switches', () => {
    const base = {
      verdict: { text: 'x', tone: 'loss' },
      fixFirst: [],
      allNumbers: [],
    };
    const explore = {
      measures: ['MTTR', 'MTBF'],
      groups: ['cell'],
      measure: 'MTTR',
      group: 'cell',
    };
    expect(pageSlotsSchema.parse({ ...base, explore }).explore?.measure).toBe('MTTR');
    expect(() =>
      pageSlotsSchema.parse({ ...base, explore: { ...explore, measure: 'OEE' } }),
    ).toThrow();
  });
});
