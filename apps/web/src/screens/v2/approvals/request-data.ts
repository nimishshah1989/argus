import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { defineResource } from '../../../data/index.js';

type SettingRow = { key: string; value: unknown };

/** The plant's settings list (Settings › Company reads the same one) and the one-key write behind both editors. */
const settings = defineResource<SettingRow[]>({ key: 'settings', path: '/api/v1/settings' });
const SETTINGS_KEY = ['settings'] as const;

export function useSettingsRows(enabled: boolean) {
  return useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: () => settings.one(),
    enabled,
    retry: false,
  });
}

/** PUT `/settings/:key`; leave and travel read the new steps from their next request on. */
export function useSaveSetting() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ key, value }: { key: string; value: unknown }) =>
      settings.update<{ ok: boolean }>(key, { value }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: SETTINGS_KEY });
      void client.invalidateQueries({ queryKey: ['leave'] });
    },
  });
}
