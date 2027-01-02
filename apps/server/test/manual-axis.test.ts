import { describe, expect, it } from 'vitest';
import { axesIn, axisAsked, rankByAxis } from '../src/modules/ai/manuals/axis.js';
import { questionInManualWords } from '../src/modules/ai/manuals/library.js';
import { loanwordsIn, withLoanwords } from '../src/modules/ai/manuals/loanwords.js';
import { searchWords } from '../src/modules/ai/manuals/passages.js';

/**
 * Search that tells axes apart and reads shop-floor words in Gujarati and Hindi letters (ADR 0474). Every text here is
 * made up: no manual text is ever in the repo.
 */

describe('axes a text names', () => {
  it('reads the axis letter before or after the word axis, in any spelling', () => {
    expect(axesIn('4010 X AXIS OVERTRAVEL')).toEqual(['X']);
    expect(axesIn('y-axis motor hot')).toEqual(['Y']);
    expect(axesIn('ZAXIS brake')).toEqual(['Z']);
    expect(axesIn('check the axis B clamp')).toEqual(['B']);
    expect(axesIn('X/Y/Z AXES not at home')).toEqual(['X', 'Y', 'Z']);
    expect(axesIn('X and Y axis lube')).toEqual(['X', 'Y']);
  });

  it('reads a letter before the Hindi or Gujarati word for axis', () => {
    expect(axesIn('X अक्ष servo alarm aa raha hai')).toEqual(['X']);
    expect(axesIn('Y એક્સિસ નો અવાજ')).toEqual(['Y']);
    expect(axesIn('X अक्षर लिखा है')).toEqual([]);
  });

  it('does not take a letter inside a word or a signal code for an axis', () => {
    expect(axesIn('MAX AXIS LOAD')).toEqual([]);
    expect(axesIn('DATA AXIS TABLE')).toEqual([]);
    expect(axesIn('check X12.3 and the servo')).toEqual([]);
  });

  it('asks about one axis only when the question names exactly one', () => {
    expect(axisAsked('X axis servo')).toBe('X');
    expect(axisAsked('X and Y axis servo')).toBeNull();
    expect(axisAsked('X axis and Y servo')).toBeNull();
    expect(axisAsked('servo alarm')).toBeNull();
  });
});

describe('ranking hits by the axis asked', () => {
  const hit = (id: string, body: string, by: string[] = ['words']) => ({ id, body, by });
  const hits = [
    hit('y', '4021 Y AXIS SERVO ALARM. Check the Y amplifier.'),
    hit('b', '4024 B AXIS SERVO ALARM. Check the B amplifier.'),
    hit('none', 'Servo amplifier ready signal lost. Check the power.'),
    hit('x', '4020 X AXIS SERVO ALARM. Check the X amplifier.'),
    hit('all', 'X/Y/Z AXES servo off: check the emergency stop.'),
  ];

  it('moves rows of other axes after the rest, keeping the order within each group', () => {
    expect(rankByAxis(hits, 'X axis servo').map((h) => h.id)).toEqual([
      'none',
      'x',
      'all',
      'y',
      'b',
    ]);
  });

  it('leaves the order alone when the question names no axis, or several', () => {
    expect(rankByAxis(hits, 'servo alarm').map((h) => h.id)).toEqual([
      'y',
      'b',
      'none',
      'x',
      'all',
    ]);
    expect(rankByAxis(hits, 'X and Y axis servo').map((h) => h.id)).toEqual([
      'y',
      'b',
      'none',
      'x',
      'all',
    ]);
  });

  it('reads the axis of a passage from its section heading too', () => {
    const under = [
      { id: 'y', body: 'Servo amplifier check.', section: 'Y AXIS', by: ['words'] },
      hits[3]!,
    ];
    expect(rankByAxis(under, 'X axis servo').map((h) => h.id)).toEqual(['x', 'y']);
  });

  it('keeps a row found by a code the question named where it is', () => {
    const coded = [hit('y', '4021 Y AXIS SERVO ALARM', ['code']), ...hits.slice(1)];
    expect(rankByAxis(coded, 'X axis servo 4021')[0]!.id).toBe('y');
  });

  it('never drops a row', () => {
    expect(rankByAxis(hits, 'X axis servo')).toHaveLength(hits.length);
  });
});

describe('shop-floor words written in Gujarati, Hindi or Hinglish', () => {
  it('adds the English words a Gujarati question writes in Gujarati letters', () => {
    expect(loanwordsIn('સ્પિન્ડલ ઓઇલ લેવલ ઓછું બતાવે છે')).toEqual([
      'spindle',
      'oil',
      'level',
      'low',
    ]);
  });

  it('adds them for Devanagari, with an ending stuck on a long word', () => {
    expect(loanwordsIn('स्पिंडल ऑयल लेवल कम दिखा रहा है')).toEqual([
      'spindle',
      'oil',
      'level',
      'low',
    ]);
    expect(loanwordsIn('સ્પિન્ડલનું મોટર ગરમ છે')).toEqual(['spindle', 'motor']);
    expect(loanwordsIn('आवाजाही बंद है')).toEqual([]);
  });

  it('reads a few Hinglish words, but not "kam", which also means work', () => {
    expect(loanwordsIn('coolant tel zyada hai')).toEqual(['oil', 'high']);
    expect(loanwordsIn('pallet changer kam nahi kar raha')).toEqual([]);
  });

  it('leaves an English question as it is', () => {
    expect(withLoanwords('spindle oil level low')).toBe('spindle oil level low');
    expect(withLoanwords('X અક્ષ સર્વો એલાર્મ')).toBe('servo alarm X અક્ષ સર્વો એલાર્મ');
  });

  it('puts the English words where the plant word pairs can find them', () => {
    const asked = questionInManualWords(withLoanwords('સ્પિન્ડલ ઓઇલ ઓછું છે'), {
      lubricant: 'spindle oil',
    });
    expect(searchWords(asked)).toEqual(['spindle', 'oil', 'low', 'lubricant']);
  });
});
