import { z } from 'zod';
import { calendarDay as day } from './plant-settings.js';

/**
 * `GET /analytics/work-flow` (ADR 0110). The page's parts are pinned by name, and the two things a reader must never
 * lose are pinned in full: how many rows a figure stands on (`coverage`), and a person's day as blocks that tile it.
 * The rest of each part is the domain's own shape (`@uptimo/domain/workflow`) and stays open.
 */
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const count = z.number().int().nonnegative();
const coverage = z.object({ rows: count, of: count }).strict();
const stat = z
  .object({
    avgMin: z.number().nullable(),
    medianMin: z.number().nullable(),
    p90Min: z.number().nullable(),
    coverage,
  })
  .strict();
const open = z.object({}).passthrough();

export const flowDayBlockSchema = z
  .object({
    kind: z.enum(['work', 'long', 'paused', 'nothing', 'ahead']),
    from: count,
    to: count,
    ticketId: z.string().nullable(),
    reason: z.string().nullable(),
    running: z.boolean(),
  })
  .strict();

const personDay = z
  .object({
    personId: z.string(),
    name: z.string(),
    date: day,
    minutes: count,
    blocks: z.array(flowDayBlockSchema),
    totals: z
      .object({
        workedMin: count,
        longMin: count,
        pausedMin: count,
        nothingMin: count,
        aheadMin: count,
        overlapMin: count,
        tickets: count,
        crewTickets: count,
      })
      .strict(),
    span: z.object({ from: count, to: count }).strict().nullable(),
  })
  .strict();

export const workFlowReplySchema = z
  .object({
    month,
    dates: z.array(day),
    months: z.array(month),
    readAt: z.string().datetime(),
    metrics: z.object({ response: stat, handsOn: stat }).passthrough(),
    anatomy: z.object({ coverage }).passthrough(),
    people: z.array(open),
    raised: z.array(open),
    raisedGroups: z.object({ nothingLogged: open, allBusy: open, nobody: open }).strict(),
    byHour: z
      .object({ grid: z.array(z.array(count)), peopleLogging: z.array(z.number()) })
      .strict(),
    fixes: z.object({ categories: z.array(z.string()), rows: z.array(open) }).strict(),
    slowStarts: z.array(open),
    pauses: z.object({ waitMin: count, vendorMin: count, reasons: z.array(open) }).strict(),
    now: z
      .object({
        working: z.array(open),
        paused: z.array(open),
        handback: z.array(open),
        notStarted: z.array(open),
      })
      .strict(),
    day: z
      .object({ date: day, minutes: count, people: z.array(personDay), raised: z.array(open) })
      .strict()
      .nullable(),
  })
  .strict();
export type WorkFlowReply = z.infer<typeof workFlowReplySchema>;
