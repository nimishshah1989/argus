import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AssetRegisterReply,
  ServiceGroup,
  ServiceLineCreate,
  ServiceLinePatch,
  ServiceLinesReply,
  ServiceRemindReply,
  ServiceTypeReply,
} from '@uptimo/shared';
import { getMe } from '../../../api.js';
import { holds, http } from '../../../data/index.js';

/** Settings > Services (ADR 0343): the company's types, the three reminders and the lines on machines. */
const BASE = '/api/v1/settings/services';
const TYPES = '/api/v1/settings/service-types';
const LINES = '/api/v1/settings/registers';

export const TYPES_KEY = ['settings', 'service-types'] as const;
export const REMIND_KEY = ['settings', 'services', 'remind'] as const;
export const LINES_KEY = ['settings', 'registers'] as const;

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

/** The words of a refused save, or nothing. */
export const errorText = (error: unknown): string => (error instanceof Error ? error.message : '');

/** Whether the signed-in login may read and write Services (the register's own right). */
export function useMayKeepServices(): { may: boolean; upload: boolean } {
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const role = me.data?.user.role;
  return { may: holds(role, 'settings.lists'), upload: holds(role, 'people.manage') };
}

export function useServiceTypes(enabled = true) {
  return useQuery({
    queryKey: TYPES_KEY,
    queryFn: async () => (await http<{ items: ServiceTypeReply[] }>(TYPES)).items,
    enabled,
    retry: false,
  });
}

/** The plant's lines, or with `machineId` one machine's lines and the lines sharing a contract with them. */
export function useServiceLines(enabled = true, machineId?: string) {
  const url = machineId ? `${LINES}?machineId=${encodeURIComponent(machineId)}` : LINES;
  return useQuery({
    queryKey: machineId ? [...LINES_KEY, machineId] : LINES_KEY,
    queryFn: async () => (await http<{ items: AssetRegisterReply[] }>(url)).items,
    enabled,
    retry: false,
  });
}

export function useRemind(enabled = true) {
  return useQuery({
    queryKey: REMIND_KEY,
    queryFn: () => http<ServiceRemindReply>(`${BASE}/remind`),
    enabled,
    retry: false,
  });
}

/** After a save: the card, the Services list (the kit list keeps its own `registers` key) and the Action Center. */
export function useRefreshServices(): () => Promise<void> {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['settings'] }),
      client.invalidateQueries({ queryKey: ['registers'] }),
      client.invalidateQueries({ queryKey: ['analytics-action-center'] }),
    ]);
  };
}

export const addServiceType = (body: {
  kind: string;
  name: string;
  form?: string | null;
  months?: number | null;
}): Promise<ServiceTypeReply> => http(TYPES, json('POST', body));

export const changeServiceType = (
  id: string,
  patch: { active?: boolean; name?: string; form?: string | null; months?: number | null },
): Promise<ServiceTypeReply> => http(`${TYPES}/${id}`, json('PUT', patch));

export const saveRemind = (group: ServiceGroup, days: number): Promise<ServiceRemindReply> =>
  http(`${BASE}/remind`, json('PUT', { group, days }));

export const addServiceLine = (body: ServiceLineCreate): Promise<ServiceLinesReply> =>
  http(`${BASE}/lines`, json('POST', body));

export const changeServiceLine = (
  id: string,
  patch: ServiceLinePatch,
): Promise<ServiceLinesReply> => http(`${BASE}/lines/${id}`, json('PATCH', patch));
