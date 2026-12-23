import { z } from 'zod';
import { calendarDay } from './plant-settings.js';

/**
 * The contract of `GET /api/v1/pm/analysis?months=1|3|12` (ADR 0315, Bhaven's review row PM20): how the PMs of a period
 * went. Each PM is one filed report of the plant's PM log, by its report day: a PM job filed in the app, or a PM line of
 * the plant's own log. The period ends today in the plant's time zone and reaches back 1, 3 or 12 months. The time a PM took is the machine time its report records (the same
 * hours Capacity by size counts as PM hours); the points ticked exist only for a PM filed in the app with a checklist.
 * "Machines out of tolerance" waits for the plant's reading limits (PM18) and is not in this reply.
 */

const id = z.guid();
const count = z.number().int().min(0);
const minutes = z.number().int().min(0);
const pct = z.number().min(0).max(100);

export const PM_ANALYSIS_MONTHS = [1, 3, 12] as const;
export type PmAnalysisMonths = (typeof PM_ANALYSIS_MONTHS)[number];
export const PM_ANALYSIS_MONTHS_DEFAULT: PmAnalysisMonths = 3;
export const pmAnalysisQuerySchema = z
  .object({ months: z.enum(['1', '3', '12']).optional() })
  .strict();
export type PmAnalysisQuery = z.infer<typeof pmAnalysisQuerySchema>;

/** One PM of the period. `ticketId`/`ref` are null for a line of the plant's own log that has no job in the app. */
export const pmAnalysisRowSchema = z
  .object({
    reportId: id,
    ticketId: id.nullable(),
    ref: z.string().nullable(),
    machineId: id,
    machineCode: z.string(),
    category: z.string().nullable(),
    cell: z.string().nullable(),
    date: calendarDay,
    /** The machine time the report records; null when it records none. */
    minutes: minutes.nullable(),
    /** The checklist points: null when the PM was not filed against a checklist. */
    points: z.object({ total: count, ticked: count }).strict().nullable(),
  })
  .strict();
export type PmAnalysisRow = z.infer<typeof pmAnalysisRowSchema>;

/** Averages over one group of PMs. `avgMinutes` reads only the PMs with a time; `tickedPct` only those with points. */
export const pmAnalysisGroupSchema = z
  .object({
    pms: count,
    timed: count,
    avgMinutes: minutes.nullable(),
    withPoints: count,
    tickedPct: pct.nullable(),
  })
  .strict();
export type PmAnalysisGroup = z.infer<typeof pmAnalysisGroupSchema>;

export const pmAnalysisReplySchema = z
  .object({
    from: calendarDay,
    to: calendarDay,
    all: pmAnalysisGroupSchema
      .extend({
        /** PMs filed with every point ticked, and with some point left unticked. */
        allTicked: count,
        someUnticked: count,
        pointsTotal: count,
        pointsTicked: count,
      })
      .strict(),
    /** By machine category, the longest average first; machines with no category are under `null`, last. */
    byCategory: z.array(pmAnalysisGroupSchema.extend({ category: z.string().nullable() }).strict()),
    /** Every PM of the period, newest first. */
    rows: z.array(pmAnalysisRowSchema),
  })
  .strict();
export type PmAnalysisReply = z.infer<typeof pmAnalysisReplySchema>;
