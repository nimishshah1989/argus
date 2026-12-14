import { describe, expect, it } from 'vitest';
import { addSpoken } from './spoken.js';

describe('addSpoken: approved spoken text in a report box', () => {
  it('fills an empty box and goes after what was typed', () => {
    expect(addSpoken('', ' Belt changed ', 4000)).toBe('Belt changed');
    expect(addSpoken('Part 6204. ', 'Bearing changed', 4000)).toBe('Part 6204. Bearing changed');
  });

  it('changes nothing when nothing was said, and never passes the limit of the box', () => {
    expect(addSpoken('typed', '  ', 4000)).toBe('typed');
    expect(addSpoken('abc', 'defgh', 6)).toBe('abc de');
  });
});
