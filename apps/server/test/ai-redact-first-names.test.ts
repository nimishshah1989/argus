import { describe, expect, it } from 'vitest';
import type { RedactionTerms } from '../src/modules/identity/index.js';
import { createRedactor, firstNamesOf } from '../src/modules/identity/redact.js';

/** ADR 0076: a bare first name and the "-bhai" / "-ben" forms are redacted too. Names are fake. */
function terms(over: Partial<RedactionTerms> = {}): RedactionTerms {
  return {
    names: ['Ramesh Fakepatel', 'Mina Fakeshah', 'Shri Person Fakedesai', 'રમેશ ફેક'],
    shortNames: [],
    phones: ['+919000000101'],
    usernames: ['ramesh.f'],
    tenantName: 'Test Plant A',
    ...over,
  };
}

describe('firstNamesOf', () => {
  it('takes the first word of a multi-word name, skipping a title, and leaves short words out', () => {
    expect(
      firstNamesOf([
        'Ramesh Fakepatel',
        'Shri Person Fakedesai',
        'Om Fake',
        'Solo',
        'Dr. Asha Fake',
      ]).sort(),
    ).toEqual(['Asha', 'Person', 'Ramesh']);
  });
});

describe('createRedactor with first names and respect suffixes', () => {
  const redactor = createRedactor(terms());

  it.each([
    ['Ramesh changed the belt', '[P1] changed the belt'],
    ['Rameshbhai changed the belt', '[P1] changed the belt'],
    ['Ramesh bhai changed the belt', '[P1] changed the belt'],
    ['Ramesh-bhai changed the belt', '[P1] changed the belt'],
    ['RAMESHBHAI changed the belt', '[P1] changed the belt'],
    ['asked Minaben to check', 'asked [P1] to check'],
    ['asked Mina ben to check', 'asked [P1] to check'],
    ['Kiranji said so', '[P1] said so'],
    ["Rameshbhai's spanner", "[P1]'s spanner"],
    ['રમેશભાઈ એ બેલ્ટ બદલ્યો', '[P1] એ બેલ્ટ બદલ્યો'],
  ])('redacts %j', (input, expected) => {
    expect(createRedactor(terms()).redact(input)).toBe(expected);
  });

  it('gives a person the same placeholder with or without the suffix', () => {
    expect(redactor.redact('Ramesh called Rameshbhai and Mina')).toBe('[P1] called [P1] and [P2]');
  });

  it('leaves words that only contain a name alone', () => {
    const own = createRedactor(terms());
    expect(own.redact('Rameshwar and Minal ran the benchmark')).toBe(
      'Rameshwar and Minal ran the benchmark',
    );
  });

  it('flags a surviving first name or suffixed form as a leak, and a redacted text as clean', () => {
    const own = createRedactor(terms());
    expect(own.leaks('call Ramesh')).toBe(true);
    expect(own.leaks('call Minaben')).toBe(true);
    expect(own.leaks(own.redact('Rameshbhai and Mina ben at Test Plant A') as string)).toBe(false);
  });

  it('turns first names and suffixes off with empty lists (the behaviour before ADR 0076)', () => {
    const old = createRedactor(terms({ firstNames: [], honorifics: [] }));
    expect(old.redact('Ramesh Fakepatel and Rameshbhai')).toBe('[P1] and Rameshbhai');
  });
});
