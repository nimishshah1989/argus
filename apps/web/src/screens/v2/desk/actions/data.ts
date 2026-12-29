import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  isPickable,
  type DeskActionsReply,
  type FocusNoteBody,
  type NudgeAckBody,
} from '@uptimo/shared';
import { getConfig } from '../../../../api.js';
import { http } from '../../../../data/index.js';
import type { CardWrite } from './model.js';

export const DESK_ACTIONS_KEY = ['desk', 'actions'] as const;

/** The board's read (ADR 0350), again every minute like the Action Center's nudges. */
export function useDeskActions(enabled: boolean) {
  return useQuery({
    queryKey: DESK_ACTIONS_KEY,
    queryFn: () => http<DeskActionsReply>('/api/v1/desk/actions'),
    enabled,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

/** The plant's machines, for codes: the same `config` read every screen shares. */
export function useMachineCodes(): (id: string) => string | null {
  const machines = useQuery({ queryKey: ['config'], queryFn: getConfig }).data?.machines ?? [];
  const byId = new Map(machines.map((m) => [m.id, m.code]));
  return (id) => byId.get(id) ?? null;
}

/** The plant's people by name, the owner list of "Give to someone" (as the Action Center's own form lists them). */
export function usePeopleNames(): string[] {
  const people = useQuery({ queryKey: ['config'], queryFn: getConfig }).data?.people ?? [];
  return people.filter(isPickable).map((p) => p.name);
}

export interface GiveBody {
  owner: string;
  due: string;
  note: string;
}

function give(write: CardWrite, body: GiveBody): Promise<unknown> {
  if (write.kind === 'nudge') {
    const ack: NudgeAckBody = {
      status: 'ack',
      ...(body.owner ? { owner: body.owner } : {}),
      ...(body.due ? { due: body.due } : {}),
      ...(body.note ? { note: body.note } : {}),
    };
    return http(`/api/v1/analytics/action-center/nudges/${encodeURIComponent(write.key)}`, {
      method: 'PUT',
      body: JSON.stringify(ack),
    });
  }
  if (write.kind === 'focus') {
    const note: FocusNoteBody = {
      period: write.period,
      action: write.key,
      status: write.status === 'prog' ? 'prog' : 'open',
      owner: body.owner,
      note: body.note || write.note,
    };
    return http('/api/v1/analytics/team-focus/notes', {
      method: 'PUT',
      body: JSON.stringify(note),
    });
  }
  return Promise.reject(new Error('An approval is answered on its own card.'));
}

/** Hand a card to someone; the board is read again after, so every count moves together. */
export function useGive() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ write, body }: { write: CardWrite; body: GiveBody }) => give(write, body),
    onSettled: () => void client.invalidateQueries({ queryKey: DESK_ACTIONS_KEY }),
  });
}
