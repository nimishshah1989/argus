import type { FixSearchCase, FixSearchReply } from '@uptimo/shared/fix-search';

/**
 * The Desk's Fix Finder (Bhaven's review row 86, ADR 0202), as the page reads it: the address that opens it with a
 * machine and words filled in, the API address for one search, and the reply cut into the three groups the page
 * shows in order (this machine, other machines of its type, the rest of the plant), empty groups left out.
 */

export type FixWhere = FixSearchCase['where'];
export const FIX_WHERE: readonly FixWhere[] = ['this-machine', 'same-type', 'other'];

/** The page's own address, `/desk/fix`, with the machine and words a ticket hands it. */
export function fixPageHref(ask: { machineId?: string | null; q?: string | null } = {}): string {
  const params = new URLSearchParams();
  if (ask.machineId) params.set('machine', ask.machineId);
  const q = ask.q?.trim();
  if (q) params.set('q', q);
  const query = params.toString();
  return query ? `/desk/fix?${query}` : '/desk/fix';
}

/** The API address for one search, or null when there is nothing to search (no words and no machine). */
export function fixSearchUrl(q: string, machineId: string): string | null {
  const words = q.trim();
  if (words === '' && machineId === '') return null;
  const params = new URLSearchParams();
  if (words) params.set('q', words);
  if (machineId) params.set('machineId', machineId);
  return `/api/v1/analytics/fix-search?${params.toString()}`;
}

export interface FixGroup {
  readonly where: FixWhere;
  readonly cases: readonly FixSearchCase[];
}

/** The reply's cases in the page's three groups, in order, each group's own order kept. */
export function fixGroups(reply: Pick<FixSearchReply, 'cases'>): FixGroup[] {
  return FIX_WHERE.map((where) => ({
    where,
    cases: reply.cases.filter((item) => item.where === where),
  })).filter((group) => group.cases.length > 0);
}

/** A plant day (`YYYY-MM-DD`) as a technician reads it: "2 Nov 2026". */
export function fixDay(day: string): string {
  const at = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(at.getTime())) return day;
  return at.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
