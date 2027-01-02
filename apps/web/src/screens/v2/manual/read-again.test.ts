import { describe, expect, it } from 'vitest';
import { readAgainOffered, readingState } from './settings-model.js';

/** "Read again" on a manual's page (ADR 0473). */
const manual = (extra: object = {}) =>
  ({
    models: [],
    replaced: false,
    status: 'ready',
    pages: 10,
    pagesRead: 10,
    readingAgain: false,
    scanned: true,
    ...extra,
  }) as never;

describe('reading a manual again', () => {
  it('shows how far a second reading has got, while the manual stays in use', () => {
    expect(readingState(manual({ readingAgain: true, pagesRead: 4 }))).toEqual({
      key: 'manual.set.again',
      values: { read: 4, pages: 10 },
    });
    expect(readingState(manual()).key).toBe('manual.set.ready');
  });

  it('offers the button only on a ready, scanned manual that is not being read and not replaced', () => {
    expect(readAgainOffered(manual())).toBe(true);
    expect(readAgainOffered(manual({ readingAgain: true, pagesRead: 2 }))).toBe(false);
    expect(readAgainOffered(manual({ status: 'reading', pagesRead: 2 }))).toBe(false);
    expect(readAgainOffered(manual({ status: 'failed' }))).toBe(false);
    expect(readAgainOffered(manual({ replaced: true }))).toBe(false);
    // A text PDF has no scanned pages to read again.
    expect(readAgainOffered(manual({ scanned: false }))).toBe(false);
  });
});
