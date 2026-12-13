import { describe, expect, it } from 'vitest';
import type { RedactionTerms } from '../src/modules/identity/index.js';
import { createRedactor, firstNamesOf } from '../src/modules/identity/redact.js';

/** ADR 0076: a bare first name and the "-bhai" / "-ben" forms are redacted too. Names are fake. */
function terms(over: Partial<RedactionTerms> = {}): RedactionTerms {
  return {
    names: ['Tarak Fakepatel', 'Navya Fakeshah', 'Shri Ojas Fakedesai', 'તારક ફેક'],
    shortNames: [],
    phones: ['+919000000101'],
    usernames: ['tarak.f'],
    tenantName: 'Test Plant A',
    ...over,
  };
}

describe('firstNamesOf', () => {
  it('takes the first word of a multi-word name, skipping a title, and leaves short words out', () => {
    expect(
      firstNamesOf([
        'Tarak Fakepatel',
        'Shri Ojas Fakedesai',
        'Om Fake',
        'Solo',
        'Dr. Asha Fake',
        'Mr Zubin',
      ]).sort(),
    ).toEqual(['Asha', 'Ojas', 'Tarak', 'Zubin']);
  });
});

describe('createRedactor with first names and respect suffixes', () => {
  const redactor = createRedactor(terms());

  it.each([
    ['Tarak changed the belt', '[P1] changed the belt'],
    ['Tarakbhai changed the belt', '[P1] changed the belt'],
    ['Tarak bhai changed the belt', '[P1] changed the belt'],
    ['Tarak-bhai changed the belt', '[P1] changed the belt'],
    ['TARAKBHAI changed the belt', '[P1] changed the belt'],
    ['asked Navyaben to check', 'asked [P1] to check'],
    ['asked Navya ben to check', 'asked [P1] to check'],
    ['Ojasji said so', '[P1] said so'],
    ["Tarakbhai's spanner", "[P1]'s spanner"],
    ['તારકભાઈ એ બેલ્ટ બદલ્યો', '[P1] એ બેલ્ટ બદલ્યો'],
  ])('redacts %j', (input, expected) => {
    expect(createRedactor(terms()).redact(input)).toBe(expected);
  });

  it('lets a login that starts with a first name win over the first name inside it', () => {
    const own = createRedactor(terms());
    expect(own.redact('ask tarak.f or Tarakbhai')).toBe('ask [P1] or [P2]');
    expect(own.leaks(own.redact('ask tarak.f') as string)).toBe(false);
  });

  it('gives a person the same placeholder with or without the suffix', () => {
    expect(redactor.redact('Tarak called Tarakbhai and Navya')).toBe('[P1] called [P1] and [P2]');
  });

  it('leaves words that only contain a name alone', () => {
    const own = createRedactor(terms());
    expect(own.redact('Tarakwar and Navyal ran the benchmark')).toBe(
      'Tarakwar and Navyal ran the benchmark',
    );
  });

  it('flags a surviving first name or suffixed form as a leak, and a redacted text as clean', () => {
    const own = createRedactor(terms());
    expect(own.leaks('call Tarak')).toBe(true);
    expect(own.leaks('call Navyaben')).toBe(true);
    expect(own.leaks(own.redact('Tarakbhai and Navya ben at Test Plant A') as string)).toBe(false);
  });

  it('turns first names and suffixes off with empty lists (the behaviour before ADR 0076)', () => {
    const old = createRedactor(terms({ firstNames: [], honorifics: [] }));
    expect(old.redact('Tarak Fakepatel and Tarakbhai')).toBe('[P1] and Tarakbhai');
  });
});
