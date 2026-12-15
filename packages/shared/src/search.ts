import { z } from 'zod';

/** The longest text the header search sends; longer is refused (422), never cut silently. */
export const SEARCH_MAX_LENGTH = 80;
/** Hits per group when the caller names no limit, and the most it may ask for. */
export const SEARCH_DEFAULT_LIMIT = 6;
export const SEARCH_MAX_LIMIT = 20;

/** `GET /api/v1/search?q=…&limit=…`: what was typed, trimmed; an empty search is refused. */
export const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(SEARCH_MAX_LENGTH),
  limit: z.coerce.number().int().min(1).max(SEARCH_MAX_LIMIT).default(SEARCH_DEFAULT_LIMIT),
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

/**
 * A machine found: who it is (code, make, model, category, cell), its register status, and how it is right now
 * (tickets open on it, breakdowns ever logged on it), so a result reads as a line of the register without opening it.
 */
export const searchMachineHitSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  make: z.string().nullable(),
  model: z.string().nullable(),
  category: z.string().nullable(),
  cell: z.string().nullable(),
  status: z.enum(['active', 'idle', 'scrapped']),
  openTickets: z.number().int().nonnegative(),
  breakdowns: z.number().int().nonnegative(),
});
export type SearchMachineHit = z.infer<typeof searchMachineHitSchema>;

/** A ticket found by its number or its problem text; `machineCode` is null for work not on a machine. */
export const searchTicketHitSchema = z.object({
  id: z.string().uuid(),
  ref: z.string(),
  kind: z.enum(['stopped', 'support', 'general']),
  status: z.enum(['open', 'working', 'waiting', 'closed', 'cancelled']),
  problem: z.string(),
  machineCode: z.string().nullable(),
  reportedAt: z.string(),
});
export type SearchTicketHit = z.infer<typeof searchTicketHitSchema>;

/** A person found by name; no phone number and nobody erased or switched off. */
export const searchPersonHitSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  title: z.string().nullable(),
  team: z.enum(['maintenance', 'production', 'vendor']),
});
export type SearchPersonHit = z.infer<typeof searchPersonHitSchema>;

/**
 * The header search's reply, grouped as the header draws it. A group the login may not search is an empty list, and
 * `scopes` says which groups were searched, so "nothing found" and "not yours to search" never look alike.
 */
export const searchReplySchema = z.object({
  q: z.string(),
  scopes: z.object({ machines: z.boolean(), tickets: z.boolean(), people: z.boolean() }),
  machines: z.array(searchMachineHitSchema),
  tickets: z.array(searchTicketHitSchema),
  people: z.array(searchPersonHitSchema),
});
export type SearchReply = z.infer<typeof searchReplySchema>;
