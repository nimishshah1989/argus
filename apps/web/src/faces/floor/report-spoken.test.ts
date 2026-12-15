import { describe, expect, it } from 'vitest';
import { addSpokenText, problemLangField, raiseBody } from './report-state.js';

/** Voice entry on the report (ADR 0105): the checked text fills the box, the worker's own words travel beside it. */
describe('addSpokenText', () => {
  const said = { text: 'Motor hot chhe', original: 'મોટર ગરમ છે', lang: 'gu-IN' as const };

  it('fills an empty box and keeps the words as said', () => {
    expect(addSpokenText({ problem: '', problemLang: '' }, said)).toEqual({
      problem: 'Motor hot chhe',
      problemLang: 'મોટર ગરમ છે',
    });
  });

  it('adds after what is already typed or said, never over it', () => {
    const twice = addSpokenText(addSpokenText({ problem: 'Alarm 1001.', problemLang: '' }, said), {
      text: 'Noise from spindle',
      original: 'સ્પિન્ડલમાંથી અવાજ',
      lang: 'gu-IN',
    });
    expect(twice.problem).toBe('Alarm 1001. Motor hot chhe Noise from spindle');
    // The floor card shows these words, so the typed start stays in front of them.
    expect(twice.problemLang).toBe('Alarm 1001. મોટર ગરમ છે સ્પિન્ડલમાંથી અવાજ');
  });

  it('English speech has no second text', () => {
    const out = addSpokenText(
      { problem: '', problemLang: '' },
      { text: 'coolant leak', original: null, lang: 'en-IN' },
    );
    expect(out).toEqual({ problem: 'coolant leak', problemLang: '' });
  });
});

describe('problemLangField', () => {
  it('is left out of the raise unless something was spoken in another language', () => {
    expect(problemLangField('  ')).toEqual({});
    expect(problemLangField(' મોટર ગરમ છે ')).toEqual({ problemLang: 'મોટર ગરમ છે' });
  });

  it('rides in the raise body beside the trimmed problem', () => {
    const fields = {
      kind: 'stopped',
      problem: ' Motor hot chhe ',
      ...problemLangField('મોટર ગરમ છે'),
    };
    expect(raiseBody(fields, false, false)).toEqual({
      kind: 'stopped',
      problem: 'Motor hot chhe',
      problemLang: 'મોટર ગરમ છે',
      startNow: false,
    });
  });
});
