import { describe, expect, it } from 'vitest';
import { groundManualAnswer } from '../src/modules/ai/manuals/features.js';

// Made-up passage (2 Jan 2027): a step that names a signal and its value must give the value the passage gives.
const doc = '00000000-0000-4000-8000-000000000001';
const facts = {
  passages: {
    P1: {
      documentId: doc,
      title: 'Manual',
      page: 27,
      body: '1. 80 TOOL Check gripper middle and gripper left same time "1" X21.0=X21.4=1 2. Check gripper clamp X22.6≠1',
    },
  },
  closest: [],
};
const step = (text: string) => ({
  found: true,
  safety: [],
  steps: [{ key: 'P1', text, quote: 'Check gripper middle and gripper left same time' }],
});
const kept = (text: string) =>
  (groundManualAnswer(step(text), facts).output as unknown as { steps: unknown[] }).steps.length;

describe('signal values in a step', () => {
  it('keeps a step whose signal values match the passage, spacing and leading zeros aside', () => {
    expect(kept('80 tools: check X21.0 = X21.4 = 1 together.')).toBe(1);
    expect(kept('Check the clamp signal X022.6 ≠ 1.')).toBe(1);
  });

  it('drops a step that flips a sign or a value', () => {
    expect(kept('Check X21.0=X21.4=0.')).toBe(0);
    expect(kept('Check the clamp signal X22.6=1.')).toBe(0);
    expect(kept('Check X21.0≠1.')).toBe(0);
  });
});
