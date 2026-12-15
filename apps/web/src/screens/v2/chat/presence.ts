import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from './api.js';

/** A "typing" mark lasts this long after the last word from that phone (ADR 0129). */
export const TYPING_MS = 6_000;
/** A phone says "typing" at most this often while its person keeps typing. */
export const TYPING_EVERY_MS = 3_000;

/** Who is typing where: chat id → person id → when the mark lapses. */
export type Typing = Readonly<Record<string, Readonly<Record<string, number>>>>;

/** Adds or refreshes one person's mark. */
export function typingAdd(state: Typing, threadId: string, personId: string, now: number): Typing {
  return { ...state, [threadId]: { ...state[threadId], [personId]: now + TYPING_MS } };
}

/** Drops lapsed marks; the same object when nothing lapsed, so React does not draw again. */
export function typingPrune(state: Typing, now: number): Typing {
  let changed = false;
  const next: Record<string, Record<string, number>> = {};
  for (const [threadId, people] of Object.entries(state)) {
    const kept = Object.fromEntries(Object.entries(people).filter(([, until]) => until > now));
    if (Object.keys(kept).length !== Object.keys(people).length) changed = true;
    if (Object.keys(kept).length > 0) next[threadId] = kept;
  }
  return changed ? next : state;
}

/** A chat's marks gone: its new message has arrived. */
export function typingClear(state: Typing, threadId: string): Typing {
  if (!state[threadId]) return state;
  const { [threadId]: _gone, ...rest } = state;
  return rest;
}

/** Who is typing in one chat now. */
export const typingIn = (state: Typing, threadId: string): string[] =>
  Object.keys(state[threadId] ?? {});

/** The marks, pruned every second while any is showing. */
export function useTypingMarks() {
  const [typing, setTyping] = useState<Typing>({});
  const busy = Object.keys(typing).length > 0;
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => setTyping((s) => typingPrune(s, Date.now())), 1_000);
    return () => clearInterval(timer);
  }, [busy]);
  return [typing, setTyping] as const;
}

/** For the box to write in: tells the chat "typing" when a key is pressed, at most every few seconds. */
export function useTypingSignal(threadId: string): () => void {
  const last = useRef(0);
  useEffect(() => {
    last.current = 0;
  }, [threadId]);
  return useCallback(() => {
    const now = Date.now();
    if (now - last.current < TYPING_EVERY_MS) return;
    last.current = now;
    void api.sendTyping(threadId).catch(() => undefined);
  }, [threadId]);
}
