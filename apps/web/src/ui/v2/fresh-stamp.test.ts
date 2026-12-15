// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ageOf, FreshStamp } from './fresh-stamp.js';
import { EntityChip, initialsOf } from './entity-chip.js';

describe('the freshness stamp', () => {
  it('says just now under a minute, whole minutes under an hour, then whole hours', () => {
    expect(ageOf(0)).toEqual({ key: 'fresh.now' });
    expect(ageOf(59_999)).toEqual({ key: 'fresh.now' });
    expect(ageOf(60_000)).toEqual({ key: 'fresh.minutes', n: 1 });
    expect(ageOf(59 * 60_000 + 59_000)).toEqual({ key: 'fresh.minutes', n: 59 });
    expect(ageOf(3_600_000)).toEqual({ key: 'fresh.hours', n: 1 });
    expect(ageOf(-5)).toEqual({ key: 'fresh.now' });
  });

  it('draws nothing when no query client is around (a static page, a test)', () => {
    expect(renderToStaticMarkup(createElement(FreshStamp))).toBe('');
  });
});

describe('a person chip', () => {
  it('takes the first letters of up to two words, upper case', () => {
    expect(initialsOf('Bipin')).toBe('B');
    expect(initialsOf('  bipin  patel  ')).toBe('BP');
    expect(initialsOf('Sagar T Shah')).toBe('ST');
    expect(initialsOf('')).toBe('');
  });

  it('wears the initials where a machine or cell keeps its icon', () => {
    const chip = (kind: 'person' | 'machine') =>
      renderToStaticMarkup(createElement(EntityChip, { kind, id: 'x', label: 'Mohit K' }));
    expect(chip('person')).toContain('v2-avatar');
    expect(chip('person')).toContain('MK');
    expect(chip('machine')).not.toContain('v2-avatar');
  });
});
