import { describe, expect, it } from 'vitest';
import { signCount } from './data.js';

describe("the Actions tab's count (leave and travel claims)", () => {
  it('counts travel claims waiting for the signer, not only leave', () => {
    const leave = { toSign: [1, 2, 3, 4] };
    const travel = { toSign: [1, 2] };
    expect(signCount(leave, travel)).toBe(6);
  });

  it('shows what has answered, and nothing until one kind has', () => {
    expect(signCount({ toSign: [1] }, undefined)).toBe(1);
    expect(signCount(undefined, { toSign: [1, 2] })).toBe(2);
    expect(signCount(undefined, undefined)).toBeUndefined();
    expect(signCount({ toSign: [] }, { toSign: [] })).toBe(0);
  });
});
