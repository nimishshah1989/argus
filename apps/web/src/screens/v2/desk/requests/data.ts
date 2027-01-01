import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LeaveFile, LeaveHomeReply, LeaveRequest, LeaveSign } from '@uptimo/shared/leave';
import { http } from '../../../../data/index.js';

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
 * How many requests wait for this person's signature: the Actions tab's count. Shares the page's read. Every Desk
 * page draws the tab bar, so a reply without the list (an older server mid-release) leaves the count out, never the page.
 */
export function useSignCount(enabled: boolean): number | undefined {
  const toSign = useLeave(enabled).data?.toSign;
  return Array.isArray(toSign) ? toSign.length : undefined;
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
