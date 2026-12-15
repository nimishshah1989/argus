import { describe, expect, it } from 'vitest';
import { TYPING_MS, typingAdd, typingClear, typingIn, typingPrune } from './presence.js';

describe('typing marks (ADR 0129)', () => {
  it('shows who is typing in a chat until the mark lapses', () => {
    const one = typingAdd({}, 'chat-a', 'p1', 1_000);
    const two = typingAdd(one, 'chat-a', 'p2', 2_000);
    expect(typingIn(two, 'chat-a')).toEqual(['p1', 'p2']);
    expect(typingIn(two, 'chat-b')).toEqual([]);
    const later = typingPrune(two, 1_000 + TYPING_MS);
    expect(typingIn(later, 'chat-a')).toEqual(['p2']);
    expect(typingIn(typingPrune(later, 2_000 + TYPING_MS), 'chat-a')).toEqual([]);
  });

  it('keeps the same object when nothing lapsed, so the screen is not drawn again', () => {
    const state = typingAdd({}, 'chat-a', 'p1', 0);
    expect(typingPrune(state, 1)).toBe(state);
  });

  it('a new message clears its chat, and only that chat', () => {
    const state = typingAdd(typingAdd({}, 'chat-a', 'p1', 0), 'chat-b', 'p2', 0);
    const cleared = typingClear(state, 'chat-a');
    expect(typingIn(cleared, 'chat-a')).toEqual([]);
    expect(typingIn(cleared, 'chat-b')).toEqual(['p2']);
    expect(typingClear(cleared, 'chat-a')).toBe(cleared);
  });
});
