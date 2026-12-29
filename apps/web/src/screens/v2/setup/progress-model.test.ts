import { describe, expect, it } from 'vitest';
import type { SetupListProgress, SetupWorkbookProgress } from '@uptimo/shared/setup-workbook';
import {
  barTone,
  biggestGaps,
  firstProblems,
  progressGroups,
  rowsToFix,
  rowsToLoad,
} from './progress-model.js';

const line = (over: Partial<SetupListProgress>): SetupListProgress => ({
  step: 'machines',
  must: true,
  done: 0,
  total: null,
  percent: 0,
  state: 'empty',
  missing: '',
  toFix: 0,
  lastLoadedAt: null,
  ...over,
});

const progress: SetupWorkbookProgress = {
  percent: 50,
  inUse: false,
  ready: false,
  targets: null,
  lists: [
    line({ step: 'segments', percent: 100, state: 'done', done: 2 }),
    line({ step: 'machines', percent: 46, state: 'partial', done: 55, total: 120, toFix: 2 }),
    line({ step: 'people', percent: 28, state: 'partial', done: 24, total: 85 }),
    line({ step: 'shifts', percent: null, state: 'no-total' }),
    line({ step: 'services', must: false, percent: 100, state: 'not-kept' }),
  ],
};

describe('setup progress page (S89)', () => {
  it('splits must-have from good-to-have lists', () => {
    const { must, nice } = progressGroups(progress);
    expect(must.map((l) => l.step)).toEqual(['segments', 'machines', 'people', 'shifts']);
    expect(nice.map((l) => l.step)).toEqual(['services']);
  });

  it('names the two must-have lists furthest from done, an unknown total first', () => {
    expect(biggestGaps(progress).map((l) => l.step)).toEqual(['machines', 'people']);
  });

  it('adds up rows to fix and rows a checked workbook would load', () => {
    expect(rowsToFix(progress)).toBe(2);
    expect(rowsToLoad([{ counts: { new: 3, change: 1 } }, { counts: { new: 0, change: 2 } }])).toBe(
      6,
    );
  });

  it('colours a list not kept as done, a list under way as partial', () => {
    expect(barTone(progress.lists[4]!)).toBe('good');
    expect(barTone(progress.lists[1]!)).toBe('part');
    expect(barTone(line({}))).toBe('none');
  });

  it('shows the first problems by row and counts the rest', () => {
    const rows = [1, 2, 3, 4, 5].map((row) => ({
      row,
      state: row === 1 ? 'new' : 'error',
      problem: `p${row}`,
    }));
    expect(firstProblems(rows, 2)).toEqual({
      shown: [
        { row: 2, problem: 'p2' },
        { row: 3, problem: 'p3' },
      ],
      more: 2,
    });
  });
});
