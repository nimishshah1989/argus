import { describe, expect, it } from 'vitest';
import { onSheet, pastedGrid } from './setup-sheet.js';
import { SETUP_WORKBOOK_STEPS } from './setup-workbook.js';

describe('pastedGrid (ADR 0364)', () => {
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

describe('onSheet (ADR 0364)', () => {
  it('speaks of tabs, not files', () => {
    expect(onSheet('Segment "CNCX" is not set up yet. Load the Segments file first.')).toBe(
      'Segment "CNCX" is not set up yet. Save it on the Segments tab first.',
    );
    expect(onSheet('Must match a code from the Groups file, in the same segment.')).toBe(
      'Must match a code from the Groups tab, in the same segment.',
    );
  });
});

describe('the lists of the workbook and the sheet (ADR 0364)', () => {
  it('leave Logins to its own upload, which hands out the one-time passwords', () => {
    expect(SETUP_WORKBOOK_STEPS).not.toContain('logins');
    expect(SETUP_WORKBOOK_STEPS).toContain('machines');
  });
});
