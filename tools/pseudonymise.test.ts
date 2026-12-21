import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pseudonymise } from '../scripts/pseudonymise-export.js';
import { PHONE, SOURCES, loadDenyList } from './pii-sources.js';
import { skipWithoutPrivateData } from './private-data.js';

// The source lists live outside git (ADR 0241); CI may run without them for now and then skips the list checks.
const NO_DATA = skipWithoutPrivateData(SOURCES.users);

const COPY = 'apps/server/test/fixtures/bhavin-export.pseudonymised.json';

describe('the pseudonymised copy of Bhavin export', () => {
  const deny = NO_DATA ? { names: [], phones: [] } : loadDenyList();
  const text = readFileSync(COPY, 'utf8');

  it.skipIf(NO_DATA)('holds no person name, not even a first name in free text', () => {
    const firstNames = new Set(deny.names.map((name) => name.split(' ')[0] as string));
    for (const first of firstNames) {
      if (first.length < 3) continue;
      expect(text, first).not.toMatch(
        new RegExp(`(?<![\\p{L}\\p{N}_])${first}(?![\\p{L}\\p{N}_])`, 'iu'),
      );
    }
  });

  it('holds no phone number from the source lists', () => {
    expect([...text.matchAll(PHONE)].length).toBe(0);
  });

  it('gives one person one number however the name is written', () => {
    const out = pseudonymise(
      { a: 'jane doe (Maintenance)', b: 'Jane said call 98250 12345 now', c: 'Operator' },
      { names: ['jane doe'], phones: [] },
    ).value as Record<string, string>;
    expect(out.a).toBe('Person 01 (Maintenance)');
    expect(out.b).toBe('Person 01 said call +919999900000 now');
    expect(out.c).toBe('Operator');
  });

  it('codes a word before an honorific even when no list names it, and the same word gets the same number', () => {
    const out = pseudonymise(
      {
        a: 'Fakeword Bhai arrived',
        b: 'Dear Sir, thanks',
        c: 'with fakeword bhai at 3, Qxzy sir too',
      },
      { names: [], phones: [] },
    ).value as Record<string, string>;
    expect(out.a).toBe('Person 01 Bhai arrived');
    expect(out.b).toBe('Dear Sir, thanks');
    expect(out.c).toBe('with Person 01 bhai at 3, Person 02 sir too');
  });

  it('leaves no name before an honorific in the pseudonymised copy', () => {
    const left = [...text.matchAll(/([\p{L}]+)\s+(?:bhai|sir|ji|madam|saheb)\b/giu)]
      .map((m) => m[1] as string)
      .filter(
        (word) =>
          !/^(?:person|dear|yes|no|hello|ok|okay|thanks|please|sorry|good)$/i.test(word) &&
          !/^\d+$/.test(word),
      );
    expect(left).toEqual([]);
  });
});
