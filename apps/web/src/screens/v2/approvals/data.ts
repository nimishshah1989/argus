import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApprovalKind, ApprovalsReply } from '@uptimo/shared';
import { http } from '../../../data/index.js';

const URL = '/api/v1/approvals';
export const APPROVALS_KEY = ['approvals'] as const;

/** The switches and the changes the reader may see; read again every 30 s like the Action Center. */
export function useApprovals(enabled = true) {
  return useQuery({
    queryKey: APPROVALS_KEY,
    queryFn: () => http<ApprovalsReply>(URL),
    enabled,
    refetchInterval: 30_000,
    staleTime: 15_000,
    retry: false,
  });
}

function useWrite<A>(request: (args: A) => Promise<ApprovalsReply>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: (reply) => client.setQueryData(APPROVALS_KEY, reply),
    // A refused approval (the change itself was refused) still changed the row: read it again.
    onError: () => void client.invalidateQueries({ queryKey: APPROVALS_KEY }),
  });
}

export function useSwitches() {
  return useWrite((on: ApprovalKind[]) =>
    http<ApprovalsReply>(`${URL}/switches`, { method: 'PUT', body: JSON.stringify({ on }) }),
  );
}

export type Decision = 'approve' | 'refuse' | 'withdraw';

export function useDecide() {
  return useWrite(({ id, how }: { id: string; how: Decision }) =>
    http<ApprovalsReply>(`${URL}/${encodeURIComponent(id)}/${how}`, {
      method: 'POST',
      body: '{}',
    }),
  );
}
