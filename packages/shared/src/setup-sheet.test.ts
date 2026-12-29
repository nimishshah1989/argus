import { describe, expect, it } from 'vitest';
import { pastedGrid } from './setup-sheet.js';

describe('pastedGrid (ADR 0362)', () => {
  it('reads Excel rows and cells, dropping the trailing line break', () => {
    expect(pastedGrid('VC-01\tVMC\tCNC\r\nVC-02\t\tCNC\r\n')).toEqual([
      ['VC-01', 'VMC', 'CNC'],
      ['VC-02', '', 'CNC'],
    ]);
  });

  it('keeps a quoted cell whole, with its own line break and quote marks', () => {
    expect(pastedGrid('"Line one\nline two"\t"Say ""hi"""\nx\ty')).toEqual([
      ['Line one\nline two', 'Say "hi"'],
      ['x', 'y'],
    ]);
  });

  it('reads one cell copied alone', () => {
    expect(pastedGrid('VC-07')).toEqual([['VC-07']]);
  });
});
