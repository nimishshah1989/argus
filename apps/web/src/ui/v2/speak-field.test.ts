// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import '../../i18n/index.js';
import { rulesToEnglish } from './speak-convert.js';
import { SpeakToFill } from './speak-field.js';

/** The kit's "speak to fill" (ADR 0105). The sheet itself is driven in `e2e/gallery/floor-speak.spec.ts`. */
describe('kit speak to fill', () => {
  it('draws one plain mic button and the keyboard-microphone hint, and no open sheet', () => {
    const html = renderToStaticMarkup(
      createElement(SpeakToFill, { fieldName: 'What is wrong?', onUse: () => undefined }),
    );
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('>Speak</button>');
    expect(html).not.toContain('Gujarati');
    expect(html).toContain('Mic not working?');
    expect(html).not.toContain('role="dialog"');
  });
});

describe('kit speak: the conversion that needs no service', () => {
  it('reads Gujarati script into English letters and folds the glossary terms', async () => {
    expect(await rulesToEnglish('કૂલન્ટ પાઇપ માંથી લીકેજ છે', 'gu-IN')).toEqual({
      english: 'Coolant pipe manthi leakage chhe',
      terms: ['coolant', 'pipe', 'leakage'],
      via: 'rules',
    });
  });

  it('reads Hindi the same way', async () => {
    const out = await rulesToEnglish('मशीन बंद है', 'hi-IN');
    expect(out.english).toBe('Machine stopped hai');
    expect(out.terms).toEqual(['machine', 'stopped']);
  });

  it('keeps numbers, punctuation and machine codes as written', async () => {
    const out = await rulesToEnglish('VC-6 માં પ્રેશર 2.5 bar, લીકેજ છે.', 'gu-IN');
    expect(out.english).toBe('VC-6 man pressure 2.5 bar, leakage chhe.');
  });
});
