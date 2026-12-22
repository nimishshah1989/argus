// @vitest-environment node
import type { StockPreviewReply } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../../data/index.js';
import { loadable, refusalOf } from './model.js';

/** Bug sweep 22 Dec, with an invented SAP stock file (title rows, a code per storage location, bad numbers). */
const row = (n: number, code: string, state: 'new' | 'changed' | 'same' | 'error') => ({
  row: n,
  code,
  name: code,
  state,
  problem: state === 'error' ? 'refused' : null,
  stock: 1,
  was: null,
});
const preview = (rows: StockPreviewReply['rows']): StockPreviewReply =>
  ({
    batchId: 'b',
    asOf: '2026-12-22T18:00:00.000Z',
    counts: {
      new: rows.filter((r) => r.state === 'new').length,
      changed: rows.filter((r) => r.state === 'changed').length,
      same: rows.filter((r) => r.state === 'same').length,
      error: rows.filter((r) => r.state === 'error').length,
    },
    notInFile: 0,
    rows,
  }) as StockPreviewReply;

describe('stock file: the Load button promises only what the server will load', () => {
  it('counts the rows the check did not refuse', () => {
    const p = preview([row(4, 'A', 'changed'), row(5, 'B', 'new'), row(6, 'C', 'error')]);
    expect(loadable(p)).toBe(2);
  });

  it('promises nothing when a code is on two rows: the server refuses the whole file then', () => {
    const p = preview([row(4, 'A', 'changed'), row(11, 'LMP', 'error'), row(12, 'lmp ', 'error')]);
    expect(loadable(p)).toBe(0);
  });

  it('a blank code on two rows (a totals line) is not a repeat', () => {
    const p = preview([row(4, 'A', 'changed'), row(15, '', 'error'), row(16, '', 'error')]);
    expect(loadable(p)).toBe(1);
  });
});

describe('spares refusals read as words, never as "ApiError validation 422 ..."', () => {
  const t = (key: string) => key;
  it("shows the server's own message", () => {
    const error = new ApiError('validation', 'The code X is on rows 11 and 12.', 'file', 422);
    expect(refusalOf(error, t)).toBe('The code X is on rows 11 and 12.');
  });
  it('a lost connection gets the plain sentence', () => {
    expect(refusalOf(new TypeError('Failed to fetch'), t)).toBe('spares.failed');
  });
});
