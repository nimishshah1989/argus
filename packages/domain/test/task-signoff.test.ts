import { describe, expect, it } from 'vitest';
import { asksSignoff } from '../src/signoff.js';

describe('who production is asked about (D11)', () => {
  const general = { kind: 'general' as const, selfStarted: true };
  it('a follow-up task done asks production, though it is general work started by maintenance', () => {
    expect(asksSignoff(general, 'done', true)).toBe(true);
    expect(asksSignoff(general, 'report', true)).toBe(true);
  });
  it('a task closed without being done asks nobody; other general work still asks nobody', () => {
    expect(asksSignoff(general, 'no_report', true)).toBe(false);
    expect(asksSignoff(general, 'done')).toBe(false);
  });
});
