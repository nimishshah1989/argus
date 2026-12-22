import { describe, expect, it } from 'vitest';
import { bareCell } from './cell-name.js';

describe('bareCell', () => {
  it('drops a leading "Cell" however the plant wrote it', () => {
    expect(['Cell A', 'Cell-6', 'cell1', 'CELL 3', ' Cell: B '].map(bareCell)).toEqual([
      'A',
      '6',
      '1',
      '3',
      'B',
    ]);
  });
  it('keeps names that do not start with the word', () => {
    expect(['A', '6', 'Cellular', 'Assembly', 'Cell'].map(bareCell)).toEqual([
      'A',
      '6',
      'Cellular',
      'Assembly',
      'Cell',
    ]);
  });
});
