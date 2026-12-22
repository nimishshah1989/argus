import { useEffect, useRef, useState } from 'react';
import type { PmDraftReply, PmDraftWrite } from '@uptimo/shared/pm-draft';
import { http } from '../../../../data/index.js';

/** Saves an open PM job's report as it is filled (`PUT /api/v1/tickets/:id/pm-draft`, ADR 0276 rule 4). */
export const savePmDraft = (ticketId: string, body: PmDraftWrite): Promise<PmDraftReply> =>
  http<PmDraftReply>(`/api/v1/tickets/${encodeURIComponent(ticketId)}/pm-draft`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });

/** Where the saving stands: nothing typed since it opened, saving, saved at a time, or not saved (it retries). */
export type SaveState =
  | { kind: 'idle'; at: string | null }
  | { kind: 'saving' }
  | { kind: 'saved'; at: string }
  | { kind: 'failed' };

const WAIT_MS = 1200;
const RETRY_MS = 8000;

/**
 * Saves the form a moment after the last change, and again on a failure until it goes through, so leaving the
 * page, losing signal or switching phone loses at most the last second's typing. The first render (the form as it
 * was loaded) is never saved back. `lastSavedAt` is the draft's own time when the job already had one.
 */
export function useDraftSave(
  ticketId: string,
  body: PmDraftWrite,
  lastSavedAt: string | null,
): SaveState {
  const [state, setState] = useState<SaveState>({ kind: 'idle', at: lastSavedAt });
  const text = JSON.stringify(body);
  const first = useRef(text);
  useEffect(() => {
    if (text === first.current) return undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const run = async (): Promise<void> => {
      setState({ kind: 'saving' });
      try {
        const saved = await savePmDraft(ticketId, JSON.parse(text) as PmDraftWrite);
        if (!cancelled) setState({ kind: 'saved', at: saved.savedAt });
      } catch {
        if (cancelled) return;
        setState({ kind: 'failed' });
        timer = setTimeout(() => void run(), RETRY_MS);
      }
    };
    timer = setTimeout(() => void run(), WAIT_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [ticketId, text]);
  return state;
}
