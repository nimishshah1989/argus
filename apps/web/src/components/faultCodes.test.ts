import { describe, expect, it } from 'vitest';
import {
  EMPTY_DRAFT,
  choose,
  codesBody,
  codesOfKind,
  confirmAll,
  readingOf,
  shownCode,
  suggestion,
} from './faultCodes.js';

const reading = readingOf('ATC arm stuck', 'Replaced the proximity sensor');

describe('close-out part and fault codes', () => {
  it('suggests from the words, never a cause', () => {
    expect(suggestion(reading, 'system')?.code).toBe('ATC');
    expect(suggestion(reading, 'part')?.code).toBe('SENSOR');
    expect(suggestion(reading, 'cause')).toBeNull();
  });

  it('sends nothing until the person checks the codes', () => {
    expect(codesBody(EMPTY_DRAFT, reading)).toBeUndefined();
  });

  it('"Looks right" keeps the suggestions and adds what was done', () => {
    const body = codesBody(confirmAll(EMPTY_DRAFT, reading), reading);
    expect(body).toMatchObject({ system: 'ATC', part: 'SENSOR', action: 'REPLACE' });
    expect(body?.cause).toBeUndefined();
  });

  it('a change keeps the other suggestions and the person can clear a field', () => {
    let draft = choose(EMPTY_DRAFT, reading, 'cause', 'WEAR');
    expect(draft.confirmed).toBe(true);
    expect(codesBody(draft, reading)).toMatchObject({ system: 'ATC', cause: 'WEAR' });
    draft = choose(draft, reading, 'part', '');
    expect(shownCode(draft, reading, 'part')).toBe('');
    expect(shownCode(choose(draft, reading, 'fault', 'BROKEN'), reading, 'part')).toBe('');
    expect(codesBody(draft, reading)?.part).toBeUndefined();
  });

  it('lists each code once', () => {
    const faults = codesOfKind('fault');
    expect(new Set(faults).size).toBe(faults.length);
    expect(faults).toContain('STUCK');
  });
});
