import { describe, expect, it } from 'vitest';
import { deltaTone } from './table-rhythm.js';

describe('a report change cell says good or bad, not up or down', () => {
  it('reads more of a loss as loss and less as gain', () => {
    expect(deltaTone('▲ 4.3')).toBe('loss');
    expect(deltaTone('▲ +2')).toBe('loss');
    expect(deltaTone('▼ 13.8')).toBe('gain');
    expect(deltaTone('▼ −1.5')).toBe('gain');
  });
  it('leaves a dash, no change and plain text untoned', () => {
    expect(deltaTone('—')).toBeNull();
    expect(deltaTone('no change')).toBeNull();
    expect(deltaTone('7.3')).toBeNull();
  });
});
