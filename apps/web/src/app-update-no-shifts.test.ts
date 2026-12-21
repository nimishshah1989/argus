import { afterEach, describe, expect, it, vi } from 'vitest';
import { inChangeover } from './app-update.js';

describe('inChangeover without shifts', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is false and builds no clock (it runs on every render of every page)', () => {
    const formatter = vi.spyOn(Intl, 'DateTimeFormat');
    expect(inChangeover(new Date('2026-12-21T02:20:00Z'), [], 'Asia/Kolkata')).toBe(false);
    expect(formatter).not.toHaveBeenCalled();
  });
});
