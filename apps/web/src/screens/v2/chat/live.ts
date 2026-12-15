import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { liveEventSchema } from '@uptimo/shared';
import { openStream } from '../../../data/index.js';
import * as api from './api.js';
import { typingAdd, typingClear, useTypingMarks, type Typing } from './presence.js';

/** Events for the same chat that arrive within this time are read once: a room of 30 phones answers together. */
const GATHER_MS = 800;

/**
 * The Chat screen's live stream (ADR 0128): on each event, reads the chat list and that chat again, and tells the
 * server this phone has received new messages, which turns the sender's tick to "Delivered". Returns whether the
 * stream is open, so the screen can poll slowly while it is and quickly while it is not, and who is typing where
 * (ADR 0129). A person's Chat opening or closing reads the "online" list again.
 */
export function useChatStream(): { live: boolean; typing: Typing } {
  const client = useQueryClient();
  const [live, setLive] = useState(false);
  const [typing, setTyping] = useTypingMarks();
  useEffect(() => {
    const due = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let deliver = false;
    const flush = () => {
      timer = undefined;
      void client.invalidateQueries({ queryKey: api.THREADS_KEY });
      for (const threadId of due) {
        void client.invalidateQueries({ queryKey: api.messagesKey(threadId) });
        void client.invalidateQueries({ queryKey: api.membersKey(threadId) });
      }
      due.clear();
      if (deliver) void api.markDelivered().catch(() => undefined);
      deliver = false;
    };
    const onData = (data: string) => {
      const event = liveEventSchema.safeParse(safeJson(data));
      if (!event.success) return;
      const e = event.data;
      if (e.kind === 'online') return void client.invalidateQueries({ queryKey: api.ONLINE_KEY });
      if (e.kind === 'typing')
        return setTyping((s) => typingAdd(s, e.threadId, e.personId, Date.now()));
      due.add(e.threadId);
      if (e.kind === 'message') {
        deliver = true;
        setTyping((s) => typingClear(s, e.threadId));
      }
      timer ??= setTimeout(flush, GATHER_MS);
    };
    void api.markDelivered().catch(() => undefined);
    const stop = openStream(api.STREAM_PATH, onData, setLive);
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [client, setTyping]);
  return { live, typing };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
