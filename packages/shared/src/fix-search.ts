import { z } from 'zod';

/**
 * The Desk's Fix Finder (Bhaven's review row 86, ADR 0202): `GET /analytics/fix-search?q=<words>&machineId=<id>`. The
 * plant's past breakdowns that match what the technician typed, the chosen machine's own first, then other machines
 * of its type, then the rest of the plant; each with what was done, the spares, who did it and the hours.
 */
export const fixSearchQuerySchema = z
  .object({
    q: z.string().max(200).optional(),
    machineId: z.string().uuid().optional(),
  })
  .strict();
export type FixSearchQuery = z.infer<typeof fixSearchQuerySchema>;

export const fixSearchCaseSchema = z
  .object({
    ticketId: z.string(),
    machineId: z.string(),
    machineCode: z.string(),
    date: z.string(),
    problem: z.string(),
    action: z.string(),
    spares: z.string(),
    doneBy: z.string(),
    hours: z.number().nonnegative(),
    match: z.number().int().min(0).max(100),
    where: z.enum(['this-machine', 'same-type', 'other']),
  })
  .strict();
export type FixSearchCase = z.infer<typeof fixSearchCaseSchema>;

export const fixSearchReplySchema = z
  .object({
    query: z.string(),
    machineId: z.string().nullable(),
    cases: z.array(fixSearchCaseSchema),
  })
  .strict();
export type FixSearchReply = z.infer<typeof fixSearchReplySchema>;
