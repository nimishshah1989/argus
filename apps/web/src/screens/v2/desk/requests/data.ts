import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LeaveFile, LeaveHomeReply, LeaveRequest, LeaveSign } from '@uptimo/shared/leave';
import { getMe } from '../../../../api.js';
import { http } from '../../../../data/index.js';
import { useTravelRequests } from '../../travel/api.js';
import { hasTravel } from '../../travel/request-source.js';

const URL = '/api/v1/leave';
export const LEAVE_KEY = ['leave'] as const;

/** My leave, what waits for me to sign, and the company's types and steps (ADR 0431); again every minute. */
export function useLeave(enabled = true) {
  return useQuery({
    queryKey: LEAVE_KEY,
    queryFn: () => http<LeaveHomeReply>(URL),
    enabled,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

/**
 * How many requests of every kind wait for this person's signature, or undefined until one kind has answered. Leave
 * and travel claims both count: an approver who sees the Actions count must find every request behind it.
 */
export function signCount(
  ...kinds: ({ toSign: readonly unknown[] } | undefined)[]
): number | undefined {
  // a reply without the list (an older server mid-release) leaves that kind out, never the page
  const read = kinds.filter((k) => Array.isArray(k?.toSign)) as { toSign: readonly unknown[] }[];
  return read.length ? read.reduce((sum, k) => sum + k.toSign.length, 0) : undefined;
}

/** The Actions tab's count: leave and travel claims waiting for this person. Shares the pages' reads. */
export function useSignCount(enabled: boolean): number | undefined {
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const leave = useLeave(enabled).data;
  const travel = useTravelRequests(enabled && hasTravel(me)).data;
  return signCount(leave, travel);
}

/** Any write, then the page is read again so the balance, the lists and the Actions board move together. */
function useWrite<A>(request: (args: A) => Promise<LeaveRequest>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSettled: () => void client.invalidateQueries({ queryKey: LEAVE_KEY }),
  });
}

export function useFileLeave() {
  return useWrite((body: LeaveFile) =>
    http<LeaveRequest>(URL, { method: 'POST', body: JSON.stringify(body) }),
  );
}

export function useSignLeave() {
  return useWrite(({ id, body }: { id: string; body: LeaveSign }) =>
    http<LeaveRequest>(`${URL}/${encodeURIComponent(id)}/sign`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  );
}

export function useCancelLeave() {
  return useWrite((id: string) =>
    http<LeaveRequest>(`${URL}/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: '{}' }),
  );
}
