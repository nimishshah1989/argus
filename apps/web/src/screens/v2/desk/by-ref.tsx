import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '../../../ui/v2/screen-states.js';
import { searchPlant } from '../search/find.js';

/** An address part shaped like a ticket reference as people write one: letters, a dash, a number (`WR-1`, `WR-PM-0001`). */
export const looksLikeRef = (id: string): boolean => /^[A-Za-z][A-Za-z-]*-\d+$/.test(id.trim());

/** A reference as one key: case, punctuation and leading zeros do not count, so `bd41` is `BD-0041`. */
export const refKey = (ref: string): string =>
  ref
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^([A-Z]*)0+(?=\d)/, '$1');

/**
 * `/desk/WR-1`, typed or pasted from a message: the plant's ticket with that reference opens at its own address.
 * Only the same reference counts, so `WR-1` never opens `WR-12`. When no ticket has that reference (or the search
 * cannot be asked), the address is read as an id as before, and the ticket page says when nothing is there.
 */
export function TicketByRef({ typed, page }: { typed: string; page: ReactNode }): ReactNode {
  const key = refKey(typed);
  const found = useQuery({
    queryKey: ['ticket-by-ref', key],
    queryFn: async () =>
      (await searchPlant(typed.trim())).tickets.find((hit) => refKey(hit.ref) === key) ?? null,
  });
  if (found.isPending) return <Skeleton />;
  if (found.data) return <Navigate to={`/desk/${found.data.id}`} replace />;
  return page;
}
