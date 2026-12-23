import { describe, expect, it } from 'vitest';
import type { PmCheckItem } from '@uptimo/shared';
import { allOk, checkKey, splitChecks, tickOf, unanswered } from './checks-model.js';

const item: PmCheckItem = {
  machineId: 'm1',
  machineCode: 'TC-01',
  cell: 'Cell 1',
  typeId: 't1',
  name: 'Daily check',
  doneBy: 'operator',
  standardMinutes: 15,
  dueOn: '2026-12-23',
  points: [
    { id: '1', label: 'Oil level' },
    { id: '2', label: 'Air pressure' },
  ],
  done: null,
};

describe('a check on the Floor', () => {
  it('waits for every point, and never takes an unanswered one as OK', () => {
    expect(unanswered(item, {})).toBe(2);
    expect(unanswered(item, { '1': true })).toBe(1);
    expect(unanswered(item, { '1': true, '2': false })).toBe(0);
    expect(unanswered(item, allOk(item))).toBe(0);
  });

  it('sends the points that are not OK', () => {
    expect(tickOf(item, { '1': true, '2': false })).toEqual({
      machineId: 'm1',
      typeId: 't1',
      notOk: ['2'],
    });
    expect(tickOf(item, allOk(item)).notOk).toEqual([]);
  });

  it('keeps the ones to do before the ones done', () => {
    const done = { ...item, machineId: 'm2', done: { by: 'Ravi', at: '', notOk: [] } };
    expect(splitChecks([done, item])).toEqual({ todo: [item], done: [done] });
  });

  it('leaves one ticked just now in its place, so its result is seen', () => {
    const next = { ...item, machineId: 'm2', machineCode: 'TC-02' };
    const saved = { ...item, done: { by: 'Ravi', at: '', notOk: ['Oil level'] } };
    expect(splitChecks([next, saved], new Set([checkKey(saved)]))).toEqual({
      todo: [saved, next],
      done: [],
    });
  });
});
