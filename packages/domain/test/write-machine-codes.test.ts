import { describe, expect, it } from 'vitest';
import { readNumber, writeMachineCodes } from '../src/glossary/index.js';

const MACHINES = [
  { id: 'lt2', code: 'LT-02' },
  { id: 'vc22', code: 'VC-22' },
  { id: 'hmc4', code: 'HMC-4' },
  { id: 'tc22', code: 'TC-22' },
];

describe('glossary: machine codes written as the register writes them', () => {
  it('reads a spoken leading zero ("zero two")', () => {
    expect(readNumber(['Zero', 'Two'])).toEqual({ value: 2, used: 2 });
    expect(readNumber(['ज़ीरो', 'टू'])).toEqual({ value: 2, used: 2 });
  });

  it('turns letters and a number said as words into the code, keeping punctuation and spacing', () => {
    expect(
      writeMachineCodes(
        'The LT Zero Two machine is off, oil is leaking from the spindle.',
        MACHINES,
      ),
    ).toBe('The LT-02 machine is off, oil is leaking from the spindle.');
    expect(writeMachineCodes('LT 02 stopped.\nVC twenty two too.', MACHINES)).toBe(
      'LT-02 stopped.\nVC-22 too.',
    );
    expect(writeMachineCodes('HMC four, coolant', MACHINES)).toBe('HMC-4, coolant');
    expect(writeMachineCodes('Check LT-02.', MACHINES)).toBe('Check LT-02.');
  });

  it('leaves a number alone, an unknown code and plain text as they were', () => {
    expect(writeMachineCodes('machine number 22 is noisy', MACHINES)).toBe(
      'machine number 22 is noisy',
    );
    expect(writeMachineCodes('ZZ 9 is fine', MACHINES)).toBe('ZZ 9 is fine');
    expect(writeMachineCodes('', MACHINES)).toBe('');
  });
});
