import { z } from 'zod';

/**
 * `GET /api/v1/analytics/response-repair` (Bhaven's review rows 10 and 19): the average time from a breakdown being
 * reported to work starting (response) and the average hands-on repair time, for the machine segments the plant
 * counts (CNC by default, the setting `analytics.response-scope`). Only breakdowns with clock times count: a row loaded
 * from the old log has none. Minutes, one decimal.
 */
const minutes = z.number().nonnegative().nullable();

export const responseRepairRowSchema = z
  .object({
    /** A machine code, or a month `YYYY-MM`. */
    key: z.string(),
    tickets: z.number().int().nonnegative(),
    avgResponseMin: minutes,
    avgRepairMin: minutes,
  })
  .strict();
export type ResponseRepairRow = z.infer<typeof responseRepairRowSchema>;

/** One timed breakdown, for the drill-down's list and Excel (Bhaven's review row 19). */
export const responseRepairEntrySchema = z
  .object({
    ticketId: z.string(),
    ref: z.string(),
    /** The plant day it was reported, `YYYY-MM-DD`. */
    date: z.string(),
    machine: z.string(),
    /** The shift on its breakdown report; empty when none was written. */
    shift: z.string(),
    /** Who led the work; empty when nobody is recorded. */
    person: z.string(),
    responseMin: minutes,
    repairMin: minutes,
  })
  .strict();
export type ResponseRepairEntry = z.infer<typeof responseRepairEntrySchema>;

export const responseRepairReplySchema = z
  .object({
    /** The plant days read, inclusive. */
    from: z.string(),
    to: z.string(),
    /** The segment codes counted, e.g. `["CNC"]`. */
    segments: z.array(z.string()),
    /** Breakdowns with any clock time; then how many of them carry a response time and how many a hands-on time. */
    tickets: z.number().int().nonnegative(),
    responseTickets: z.number().int().nonnegative(),
    repairTickets: z.number().int().nonnegative(),
    avgResponseMin: minutes,
    avgRepairMin: minutes,
    byMachine: z.array(responseRepairRowSchema),
    byMonth: z.array(responseRepairRowSchema),
    /** By who led the work and by shift, and every timed breakdown (row 19's drill-downs); older replies lack them. */
    byPerson: z.array(responseRepairRowSchema).optional(),
    byShift: z.array(responseRepairRowSchema).optional(),
    entries: z.array(responseRepairEntrySchema).optional(),
  })
  .strict();
export type ResponseRepairReply = z.infer<typeof responseRepairReplySchema>;

/** The setting that names which machine segments the response and repair figures count. */
export const RESPONSE_SCOPE_KEY = 'analytics.response-scope';
export const DEFAULT_RESPONSE_SCOPE: readonly string[] = ['CNC'];
