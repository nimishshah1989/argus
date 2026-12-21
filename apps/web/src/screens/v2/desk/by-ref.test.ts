import { describe, expect, it } from 'vitest';
import { isTicketId, refKey } from './by-ref.js';

describe('a ticket typed into the address', () => {
  it('tells a reference from an id', () => {
    expect(isTicketId('WR-1')).toBe(false);
    expect(isTicketId('3f2b8c1e-6a4d-4e2f-9b1a-0c7d5e8f9a10')).toBe(true);
  });

  it('reads a reference the way people type it', () => {
    expect(refKey('bd41')).toBe(refKey('BD-0041'));
    expect(refKey(' wr-1 ')).toBe('WR1');
  });

  it('never takes one reference for a longer one', () => {
    expect(refKey('WR-1')).not.toBe(refKey('WR-12'));
    expect(refKey('WR-10')).toBe('WR10');
  });
});
