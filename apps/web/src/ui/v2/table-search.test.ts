import { describe, expect, it } from 'vitest';
import { looseText, tablePage } from './table-model.js';

const rows = ['CP-01 Air compressor', 'TC-03 Turning centre', 'TC-10 Turning centre', 'VC-11 VMC'];
const find = (query: string) =>
  tablePage(rows, { query, text: (r) => r, page: 1, size: 100 }).rows.map((r) => r.slice(0, 5));

describe('table search ignores dashes, spaces and leading zeros', () => {
  it('finds a code however it is typed', () => {
    expect(find('TC3')).toEqual(['TC-03']);
    expect(find('tc 03')).toEqual(['TC-03']);
    expect(find('cp1')).toEqual(['CP-01']);
    expect(find('CP01')).toEqual(['CP-01']);
    expect(find('vc-11')).toEqual(['VC-11']);
  });
  it('keeps plain words and real numbers', () => {
    expect(find('turning')).toEqual(['TC-03', 'TC-10']);
    expect(find('10')).toEqual(['TC-10']);
    expect(looseText('Cell 06 / A')).toBe('cell6a');
  });
});
