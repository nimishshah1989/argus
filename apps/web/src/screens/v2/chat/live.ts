import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { liveEventSchema } from '@uptimo/shared';
import { openStream } from '../../../data/index.js';
import * as api from './api.js';

/** Events for the same chat that arrive within this time are read once: a room of 30 phones answers together. */
const GATHER_MS = 800;

/**
 * The Chat screen's live stream (ADR 0128): on each event, reads the chat list and that chat again, and tells the
 * server this phone has received new messages, which turns the sender's tick to "Delivered". Returns whether the
 * stream is open, so the screen can poll slowly while it is and quickly while it is not.
 */
export function useChatStream(): boolean {
  const client = useQueryClient();
  const [live, setLive] = useState(false);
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
      due.add(event.data.threadId);
      if (event.data.kind === 'message') deliver = true;
      timer ??= setTimeout(flush, GATHER_MS);
    };
    void api.markDelivered().catch(() => undefined);
    const stop = openStream(api.STREAM_PATH, onData, setLive);
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [client]);
  return live;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
