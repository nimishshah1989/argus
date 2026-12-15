import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccessChange, AccessMap, AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin } from '@uptimo/shared/people';
import { http } from '../../../data/index.js';

const MAP = '/api/v1/access';
const MAP_KEY = ['access'] as const;
const CHANGES_KEY = ['access', 'changes'] as const;
const LOGINS_KEY = ['access', 'logins'] as const;
const roleUrl = (key: string) => `${MAP}/roles/${encodeURIComponent(key)}`;

/** The plant's access map; `enabled` is false for anyone the server would refuse. */
export function useAccessMap(enabled: boolean) {
  return useQuery({ queryKey: MAP_KEY, queryFn: () => http<AccessMap>(MAP), enabled });
}

/** The newest changes to the map; "Older changes" reads the next page from where this one ended. */
export function useAccessChanges(enabled: boolean, cursor: string | null) {
  return useQuery({
    queryKey: [...CHANGES_KEY, cursor],
    queryFn: () =>
      http<{ items: AccessChange[]; nextCursor: string | null }>(
        `${MAP}/changes${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
      ),
    enabled,
  });
}

/** Every login, to show who is on a plant-made role and who can be given it. */
export function useLogins(enabled: boolean) {
  return useQuery({
    queryKey: LOGINS_KEY,
    queryFn: () => http<{ items: LoginAdmin[] }>('/api/v1/logins'),
    enabled,
  });
}

/** After any change: the map, its change log, the logins and what this login itself may do are read again. */
function useRefresh() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: MAP_KEY }),
      client.invalidateQueries({ queryKey: ['me'] }),
    ]);
  };
}

export function useAddRole(onDone: (role: AccessRole) => void) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: { name: string; base: string }) =>
      http<AccessRole>(`${MAP}/roles`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: async (role) => {
      await refresh();
      onDone(role);
    },
  });
}

export function useSaveRole(onDone: (role: AccessRole) => void) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (ask: { key: string; patch: { name?: string; capabilities?: string[] } }) =>
      http<AccessRole>(roleUrl(ask.key), { method: 'PUT', body: JSON.stringify(ask.patch) }),
    onSuccess: async (role) => {
      await refresh();
      onDone(role);
    },
  });
}

export function useResetRole(onDone: (role: AccessRole) => void) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (key: string) => http<AccessRole>(`${roleUrl(key)}/reset`, { method: 'POST' }),
    onSuccess: async (role) => {
      await refresh();
      onDone(role);
    },
  });
}

export function useDeleteRole(onDone: () => void) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (key: string) => http<{ ok: true }>(roleUrl(key), { method: 'DELETE' }),
    onSuccess: async () => {
      await refresh();
      onDone();
    },
  });
}

/**
 * Put a login on a plant-made role (`accessRoleId`), or take it off by naming the built-in role it goes back to.
 * The server settles the two together, so the login's built-in role follows the role it is given.
 */
export function useMoveLogin() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (ask: { loginId: string; body: { accessRoleId: string } | { role: string } }) =>
      http<LoginAdmin>(`/api/v1/logins/${encodeURIComponent(ask.loginId)}`, {
        method: 'PUT',
        body: JSON.stringify(ask.body),
      }),
    onSuccess: refresh,
  });
}
