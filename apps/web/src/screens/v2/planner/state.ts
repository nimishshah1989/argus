import { useCallback, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { PlannerChange, PlannerChangesReply } from '@uptimo/shared';
import { BOARD_KEY, PLANS_KEY, getBoard, postChanges, type ChangeReason } from './api.js';

/** How many steps back Undo goes: his planner keeps 40. Like his, the list lives in the page and ends with it. */
export const UNDO_DEPTH = 40;

type Applied = Extract<PlannerChangesReply, { applied: true }>;
type Refused = Extract<PlannerChangesReply, { applied: false }>;

export interface PlannerState {
  board: ReturnType<typeof useQuery<Awaited<ReturnType<typeof getBoard>>>>;
  busy: boolean;
  /** Why the last change was refused, until the next change. */
  refusals: Refused['refusals'] | null;
  failed: string | null;
  undoable: number;
  /** Placements a loaded plan left out, until the next change. */
  leftOut: number;
  change: (changes: PlannerChange[], reason?: ChangeReason) => Promise<boolean>;
  /** A change the server made itself (a loaded plan): its undo joins the list. */
  took: (reply: PlannerChangesReply) => void;
  undo: () => Promise<void>;
  dismiss: () => void;
}

type Took = (reply: PlannerChangesReply, record?: boolean) => void;

/** Sends one change and tells `took` what came back; a request that failed is a sentence for the page, not a throw. */
function useSend(
  took: Took,
  setBusy: (busy: boolean) => void,
  setFailed: (m: string | null) => void,
) {
  return useCallback(
    async (changes: PlannerChange[], reason: ChangeReason, expect: string | undefined) => {
      setBusy(true);
      setFailed(null);
      try {
        const reply = await postChanges({ changes, reason, ...(expect ? { expect } : {}) });
        took(reply, reason !== 'undo');
        return reply.applied;
      } catch (error) {
        setFailed(error instanceof Error ? error.message : String(error));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [took, setBusy, setFailed],
  );
}

/**
 * The planner's one piece of state: the board from the server and the changes sent to it. Every change names the
 * board it was made against, so two planners never overwrite each other: the second one is told the board changed.
 */
export function usePlanner(): PlannerState {
  const client = useQueryClient();
  const board = useQuery({ queryKey: BOARD_KEY, queryFn: getBoard });
  const stack = useRef<Applied['undo'][]>([]);
  const [undoable, setUndoable] = useState(0);
  const [busy, setBusy] = useState(false);
  const [refusals, setRefusals] = useState<Refused['refusals'] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [leftOut, setLeftOut] = useState(0);

  const took = useCallback(
    (reply: PlannerChangesReply, record = true) => {
      setRefusals(reply.applied ? null : reply.refusals);
      setLeftOut(reply.applied ? reply.leftOut : 0);
      if (reply.applied && record)
        stack.current = [...stack.current, reply.undo].slice(-UNDO_DEPTH);
      setUndoable(stack.current.length);
      void client.invalidateQueries({ queryKey: BOARD_KEY });
      void client.invalidateQueries({ queryKey: PLANS_KEY });
    },
    [client],
  );

  const send = useSend(took, setBusy, setFailed);

  const change = useCallback(
    (changes: PlannerChange[], reason: ChangeReason = 'edit') =>
      send(changes, reason, board.data?.fingerprint),
    [send, board.data?.fingerprint],
  );

  const undo = useCallback(async () => {
    const last = stack.current.at(-1);
    if (!last) return;
    const ok = await send(last.changes, 'undo', last.expect);
    // An undo that can no longer land (somebody changed the board since) is dropped with everything before it.
    stack.current = ok ? stack.current.slice(0, -1) : [];
    setUndoable(stack.current.length);
  }, [send]);

  const dismiss = useCallback(() => {
    setRefusals(null);
    setFailed(null);
    setLeftOut(0);
  }, []);

  return {
    board,
    busy,
    refusals,
    failed,
    undoable,
    leftOut,
    change,
    took: (reply) => took(reply),
    undo,
    dismiss,
  };
}
