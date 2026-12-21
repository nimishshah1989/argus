import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { isUuid } from '@uptimo/shared';
import { EmptyState, ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { searchPlant } from '../search/find.js';

/** A ticket's id in an address, or its reference (`WR-1`) as a person types it. */
export const isTicketId = (id: string): boolean => isUuid(id);

/** A reference as one key: case, punctuation and leading zeros do not count, so `bd41` is `BD-0041`. */
export const refKey = (ref: string): string =>
  ref
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^([A-Z]*)0+(?=\d)/, '$1');

/**
 * `/desk/WR-1`, typed or pasted from a message: the plant's ticket with that reference opens at its own address.
 * Only the same reference counts, so `WR-1` never opens `WR-12`; no such ticket says so instead of failing.
 */
export function TicketByRef({ typed }: { typed: string }): ReactNode {
  const { t } = useTranslation();
  const key = refKey(typed);
  const found = useQuery({
    queryKey: ['ticket-by-ref', key],
    queryFn: async () =>
      (await searchPlant(typed.trim())).tickets.find((hit) => refKey(hit.ref) === key) ?? null,
  });
  if (found.isPending) return <Skeleton />;
  if (found.isError) return <ErrorState onRetry={() => void found.refetch()} />;
  if (!found.data) return <EmptyState text={t('ashell.entity.notFound')} />;
  return <Navigate to={`/desk/${found.data.id}`} replace />;
}
