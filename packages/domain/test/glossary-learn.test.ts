import { describe, expect, it } from 'vitest';
import { corrections } from '../src/glossary/index.js';

describe('corrections: what the workers keep changing', () => {
  it('counts a changed word across notes and lists the most frequent first', () => {
    const pairs = [
      { heard: 'કુલર પાઇપ લીકેજ', approved: 'કૂલન્ટ પાઇપ લીકેજ' },
      { heard: 'કુલર ઓછું છે', approved: 'કૂલન્ટ ઓછું છે' },
      { heard: 'ચક ઢીલો છે', approved: 'ચક ઢીલો છે' },
      { heard: 'સ્પિંડલ ચેક', approved: 'સ્પિન્ડલ ચક' },
    ];
    expect(corrections(pairs)).toEqual([{ heard: 'કુલર', approved: 'કૂલન્ટ', count: 2 }]);
    expect(corrections(pairs, 1).map((c) => c.heard)).toEqual(['કુલર', 'ચેક']);
  });

  it('reads nothing from a rewritten sentence, and two spellings of one word are not a correction', () => {
    expect(
      corrections(
        [
          { heard: 'oil leak', approved: 'oil is leaking from the pipe' },
          { heard: 'Oil leak', approved: 'oil leak' },
          { heard: 'Oil leak', approved: 'oil leak' },
        ],
        1,
      ),
    ).toEqual([]);
  });

  it('a word swapped for a different word is not a mishearing, and punctuation is not a word', () => {
    const swapped = { heard: 'machine has stopped today', approved: 'machine has running today' };
    const comma = { heard: 'oil leak, pipe', approved: 'oil leak pipe' };
    const dot = { heard: 'spindal noise.', approved: 'spindle noise' };
    expect(corrections([swapped, swapped, comma, comma], 1)).toEqual([]);
    expect(corrections([dot, dot])).toEqual([{ heard: 'spindal', approved: 'spindle', count: 2 }]);
  });

  it('a note with most of its words changed teaches nothing, though the count is the same', () => {
    const rewritten = { heard: 'pump motor trip', approved: 'pamp moter drip' };
    expect(corrections([rewritten, rewritten], 1)).toEqual([]);
  });
});
