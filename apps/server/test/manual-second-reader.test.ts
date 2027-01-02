import { describe, expect, it } from 'vitest';
import { compareReaders } from '../src/modules/ai/manuals/codes.js';

// Made-up readings (2 Jan 2027). Tesseract reads "≠1" after a signal as "41" or "#1" fused to it ("X14.741"), and can
// glue letters in front ("GHIX1.0=1"). The signal is still there; a different signal is not.
describe('the second reader seeing a signal', () => {
  it('counts a signal as seen when "≠1" or "=1" is fused to it, or letters are glued in front', () => {
    expect(compareReaders('check X14.7≠1', 'check (X14.741)').unsure).toEqual([]);
    expect(compareReaders('check X4.6 ≠ 1', 'check X4.6# 1').unsure).toEqual([]);
    expect(compareReaders('when X1.0=1', 'when GHIX1.0=1').unsure).toEqual([]);
    expect(compareReaders('check X4.6≠1', 'check GHIX4.6#1').unsure).toEqual([]);
  });

  it('still marks a signal unsure when the second reader has another one', () => {
    expect(compareReaders('check X14.7≠1', 'check X14.11').unsure).toEqual(['X14.7']);
    expect(compareReaders('check X14.7', 'check X14.75').unsure).toEqual(['X14.7']);
    expect(compareReaders('check X14.7', 'check GHX14.7AB').unsure).toEqual(['X14.7']);
  });
});
