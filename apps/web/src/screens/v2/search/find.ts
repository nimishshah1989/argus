import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { searchReplySchema } from '@uptimo/shared';
import { http } from '../../../data/index.js';
import type { PaletteFind } from '../../../ui/v2/palette-match.js';
import { searchHits } from './hits.js';

/** `GET /api/v1/search`: the plant's machines, tickets and people that match; the reply is parsed at this boundary. */
export const searchPlant = async (q: string) =>
  searchReplySchema.parse(await http(`/api/v1/search?q=${encodeURIComponent(q)}`));

/**
 * The header search's way to the plant for a signed-in login. A preview has no login and no plant to ask, so it gets
 * none and its search lists pages only.
 */
export function usePlantFind(role: string | undefined): PaletteFind | undefined {
  const { t } = useTranslation();
  return useMemo(
    () =>
      role === undefined
        ? undefined
        : async (q: string) =>
            searchHits(await searchPlant(q), role, (key, values) => t(key, { ...values })),
    [role, t],
  );
}
