// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { radii } from './quadrant.js';

const p = (key: string, x: number, y: number) => ({ key, label: key, x, y });

describe('the size of a dot', () => {
  it('gives the biggest x × y the biggest dot, and area in proportion', () => {
    const r = radii([p('a', 10, 10), p('b', 5, 5), p('c', 1, 1)]);
    expect(r.get('a')).toBe(14);
    expect(r.get('b')).toBeCloseTo(7);
    expect(r.get('c')).toBe(4);
  });

  it('draws plain dots when nothing has a size', () => {
    const r = radii([p('a', 0, 3), p('b', 2, 0)]);
    expect([...r.values()]).toEqual([5, 5]);
  });
});
