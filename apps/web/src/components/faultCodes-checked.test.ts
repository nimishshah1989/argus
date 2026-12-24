import { describe, expect, it } from 'vitest';
import {
  EMPTY_DRAFT,
  allChecked,
  choose,
  codesBody,
  confirmAll,
  fieldState,
  readingOf,
} from './faultCodes.js';

// Tester, 24 Dec: changing one field checked all four, so untouched fields counted as agreements.
const reading = readingOf('Coolant leakage', 'Changed the coolant pipe');

describe('only the fields a person touched are checked', () => {
  it('one change checks that field; the others keep their colour and are still sent', () => {
    const draft = choose(EMPTY_DRAFT, reading, 'cause', 'WEAR');
    expect(fieldState(draft, reading, 'cause')).toBe('checked');
    expect(fieldState(draft, reading, 'system')).toBe('sure');
    expect(allChecked(draft)).toBe(false);
    expect(codesBody(draft, reading)).toMatchObject({
      system: 'COO',
      cause: 'WEAR',
      checked: ['cause'],
    });
  });

  it('each change adds its field; "Looks right" checks the rest', () => {
    let draft = choose(EMPTY_DRAFT, reading, 'cause', 'WEAR');
    draft = choose(draft, reading, 'system', 'LUB');
    expect(codesBody(draft, reading)?.checked).toEqual(['system', 'cause']);
    draft = confirmAll(draft, reading);
    expect(allChecked(draft)).toBe(true);
    expect(codesBody(draft, reading)).toMatchObject({
      system: 'LUB',
      cause: 'WEAR',
      checked: ['system', 'part', 'fault', 'cause'],
    });
  });

  it('a draft kept from before the list counts every field once sent', () => {
    const old = { codes: { system: 'COO' }, confirmed: true };
    expect(fieldState(old, reading, 'system')).toBe('checked');
    expect(allChecked(old)).toBe(true);
  });
});
