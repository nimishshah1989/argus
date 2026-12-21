import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GLOSSARY,
  GLOSSARY_TERMS,
  buildGlossary,
  nearestTerm,
  normaliseText,
  suggestSpellings,
  transliterate,
  wordKey,
} from '../src/glossary/index.js';

describe('glossary: one term for every spelling', () => {
  it.each([
    [
      'leakage',
      ['leakage', 'leakge', 'lekage', 'lekages', 'leakages', 'leakeg', 'Leakage', 'LEAKGE'],
    ],
    ['alarm', ['alarm', 'alram', 'alaram', 'aarm']],
    ['conveyor', ['conveyor', 'convayor', 'conveor', 'convyor', 'conveyer']],
    ['coolant', ['coolant', 'coolnat', 'colat', 'coolent']],
    ['geometry', ['geometry', 'geomatry', 'giyometry']],
    ['spindle', ['spindle', 'spindal', 'spinder', 'spendale']],
  ])('folds every spelling of %s into it', (term, spellings) => {
    for (const spelling of spellings) {
      expect(normaliseText(spelling).terms, spelling).toEqual([term]);
    }
  });

  it('keeps the words the worker wrote, exactly, beside the normalised form', () => {
    const written = '  Coolant LEAKGE from paip, alram on VC-6!  ';
    const out = normaliseText(written);
    expect(out.original).toBe(written);
    expect(out.normalised).toBe('coolant leakage from pipe alarm on vc-6');
    expect(out.terms).toEqual(['coolant', 'leakage', 'pipe', 'alarm']);
    expect(out.words.map((w) => w.written)).toContain('LEAKGE');
  });

  it('counts a term once however often and however differently it is spelled', () => {
    expect(normaliseText('leakge and lekage and leakage').terms).toEqual(['leakage']);
  });

  it('never folds a real look-alike word into a term', () => {
    for (const word of ['chuck', 'value', 'stock', 'cooling', 'wiring', 'tape', 'band', 'manual']) {
      const [only] = normaliseText(word).words;
      expect(only?.term === null || only?.term === word, word).toBe(true);
    }
    expect(normaliseText('chuck').terms).toEqual(['chuck']);
    expect(normaliseText('value').terms).toEqual([]);
  });

  it('no spelling is listed under two terms, and no term is another term’s spelling', () => {
    const seen = new Map<string, string>();
    for (const { term, spellings } of GLOSSARY_TERMS) {
      for (const word of [term, ...spellings]) {
        expect(seen.get(word), `${word} under ${term}`).toBeUndefined();
        seen.set(word, term);
      }
    }
  });
});

describe('glossary: Gujarati and Hindi', () => {
  it('reads Gujarati script into English letters by the rule table', () => {
    expect(transliterate('મોટર')).toBe('motar');
    expect(transliterate('લીકેજ')).toBe('likej');
    expect(transliterate('પાઇપ')).toBe('paip');
    expect(transliterate('કૂલન્ટ')).toBe('kulant');
    expect(transliterate('પંપ')).toBe('pamp');
    expect(transliterate('ચાલુ નથી')).toBe('chalu nathi');
  });

  it('reads Devanagari with the same table', () => {
    expect(transliterate('मोटर')).toBe('motar');
    expect(transliterate('पानी')).toBe('pani');
    expect(transliterate('बंद')).toBe('band');
    expect(wordKey('आवाज़')).toBe('avaj');
  });

  it('leaves English and numbers alone', () => {
    expect(transliterate('VC-6 alarm 1001')).toBe('VC-6 alarm 1001');
  });

  it('folds a spoken Gujarati sentence into terms and keeps the sentence', () => {
    const said = 'કૂલન્ટ પાઇપ માંથી લીકેજ છે';
    const out = normaliseText(said);
    expect(out.original).toBe(said);
    expect(out.terms).toEqual(['coolant', 'pipe', 'leakage']);
  });

  it('folds a spoken Hindi sentence into terms', () => {
    expect(normaliseText('मोटर से आवाज़ आ रही है, मशीन बंद').terms).toEqual([
      'motor',
      'noise',
      'machine',
      'stopped',
    ]);
  });

  it('folds Gujarati typed in English letters', () => {
    expect(normaliseText('paip saaf karyu, fen chalu nathi').terms).toEqual([
      'pipe',
      'clean',
      'fan',
      'running',
      'not',
    ]);
  });

  it('treats a script-only spelling as a term only when it was written in script', () => {
    expect(normaliseText('બંધ').terms).toEqual(['stopped']);
    expect(normaliseText('band').terms).toEqual([]);
  });
});

describe('glossary: suggest, then confirm', () => {
  it('suggests an unknown near-spelling and never applies it by itself', () => {
    const texts = ['spindel bearng noise', 'bearng changed', 'operator name'];
    expect(normaliseText('bearng').terms).toEqual([]);
    expect(suggestSpellings(texts)).toEqual([{ spelling: 'bearng', term: 'bearing', count: 2 }]);
  });

  it('never suggests a real look-alike word, a short word or a known spelling', () => {
    for (const word of ['chuck', 'value', 'stock', 'trail', 'oli', 'leakge', 'leakage']) {
      expect(nearestTerm(word), word).toBeNull();
    }
  });

  it('a confirmed spelling folds from then on; a rejected one is not asked again', () => {
    const glossary = buildGlossary([{ spelling: 'Bearng', term: 'bearing' }]);
    expect(normaliseText('bearng', glossary).terms).toEqual(['bearing']);
    expect(suggestSpellings(['bearng'], glossary)).toEqual([]);
    expect(suggestSpellings(['bearng'], DEFAULT_GLOSSARY, new Set(['bearng']))).toEqual([]);
  });

  it('a confirmed spelling can name a new term but cannot re-point a built-in one', () => {
    const glossary = buildGlossary([
      { spelling: 'gerbox', term: 'gearbox' },
      { spelling: 'leakge', term: 'gearbox' },
    ]);
    expect(normaliseText('gerbox gearbox', glossary).terms).toEqual(['gearbox']);
    expect(normaliseText('leakge', glossary).terms).toEqual(['leakage']);
  });
});

describe("glossary: the plant's own correction list", () => {
  const live = JSON.parse(
    readFileSync(
      new URL('../../../fixtures/cosmos-seed/bhavin-v3/glossary-2026-11-09.json', import.meta.url),
      'utf8',
    ),
  ) as { english_corrections: Record<string, string>; gujarati_terms: Record<string, string> };
  const rows = [...Object.entries(live.english_corrections), ...Object.entries(live.gujarati_terms)]
    .filter(([source]) => !/\s/.test(source))
    .map(([spelling, term]) => ({ spelling, term }));

  it('never disagrees with the built-in table', () => {
    for (const { spelling, term } of rows) {
      const builtIn = normaliseText(spelling).terms[0];
      const wanted = DEFAULT_GLOSSARY.bySpelling.get(term.toLowerCase()) ?? term.toLowerCase();
      if (builtIn !== undefined) expect(builtIn, spelling).toBe(wanted);
    }
  });

  it('folds every one of its single-word entries once it is loaded, script and misspelling alike', () => {
    const glossary = buildGlossary(rows);
    expect(rows.length).toBeGreaterThan(130);
    for (const { spelling } of rows) {
      expect(normaliseText(spelling, glossary).terms, spelling).toHaveLength(1);
    }
    expect(normaliseText('પિંડલ બેરીંગ leakeg', glossary).terms).toEqual([
      'spindle',
      'bearing',
      'leakage',
    ]);
  });
});
