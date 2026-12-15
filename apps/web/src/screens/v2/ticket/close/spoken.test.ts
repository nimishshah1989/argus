import { describe, expect, it } from 'vitest';
import { buildReportBody, type ReportValues } from '../../../../components/reportFields.js';
import { addSpoken, afterSpeaking, afterTyping } from './spoken.js';

describe('addSpoken: approved spoken text in a report box', () => {
  it('fills an empty box and goes after what was typed', () => {
    expect(addSpoken('', ' Belt changed ', 4000)).toBe('Belt changed');
    expect(addSpoken('Part 6204. ', 'Bearing changed', 4000)).toBe('Part 6204. Bearing changed');
  });

  it('changes nothing when nothing was said, and never passes the limit of the box', () => {
    expect(addSpoken('typed', '  ', 4000)).toBe('typed');
    expect(addSpoken('abc', 'defgh', 6)).toBe('abc de');
  });
});

describe('the words as spoken travel beside the English', () => {
  const said = { text: 'Bearing badalyun', original: 'બેરિંગ બદલ્યું' };

  it('speaking adds both texts; a second note adds to both', () => {
    const once = afterSpeaking({ value: 'Part 6204.', lang: '' }, said, 4000);
    expect(once).toEqual({ value: 'Part 6204. Bearing badalyun', lang: 'બેરિંગ બદલ્યું' });
    expect(afterSpeaking(once, { text: 'Test ok', original: 'ટેસ્ટ ઓકે' }, 4000).lang).toBe(
      'બેરિંગ બદલ્યું ટેસ્ટ ઓકે',
    );
  });

  it('English speech has no second text, typing keeps the words, and an emptied box drops them', () => {
    const english = afterSpeaking(
      { value: '', lang: '' },
      { text: 'Belt changed', original: null },
      4000,
    );
    expect(english).toEqual({ value: 'Belt changed', lang: '' });
    expect(afterTyping('બેરિંગ', 'Bearing changed today')).toEqual({
      value: 'Bearing changed today',
      lang: 'બેરિંગ',
    });
    expect(afterTyping('બેરિંગ', '  ')).toEqual({ value: '  ', lang: '' });
  });

  it('when the English does not fit in the box, the words as spoken are not added either', () => {
    const full = { value: 'x'.repeat(3995), lang: 'પહેલું' };
    expect(afterSpeaking(full, said, 4000).lang).toBe('પહેલું');
  });

  it('the report sent to the server carries them only when there are any', () => {
    const values = {
      problem: 'Spindle noise',
      observedBy: '',
      correctiveAction: 'Bearing badalyun',
      correctiveActionLang: 'બેરિંગ બદલ્યું',
      doneBy: [],
      supportedBy: '',
      downtimeMin: '',
      responseMin: '',
      repairMin: '',
      breakdownCategory: '',
      failureComponent: '',
      spareUsed: '',
      handoverName: '',
      date: '',
      shiftCode: '',
    } satisfies ReportValues;
    const body = buildReportBody(values);
    expect(body.correctiveActionLang).toBe('બેરિંગ બદલ્યું');
    expect(body.problemLang).toBeUndefined();
  });
});
