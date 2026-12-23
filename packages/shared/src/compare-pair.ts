import { z } from 'zod';
import { figureReplySchema } from './analytics.js';
import { figuresDay } from './plant-settings.js';

/**
 * Compare any two machines (ticket 585, ADR 0021): `GET /analytics/compare?a=<code>&b=<code>&asOf=YYYY-MM-DD`. No `a`
 * and `b`: the engine's own pair. The reply carries the engine's Compare figure for the pair exactly as
 * `/analytics/figures` carries `compare`, the codes the picker offers, each machine's year so far, and the value of a
 * machine hour for money roles only.
 */

/** A machine code as the plant writes it. */
const machineCode = z.string().trim().min(1).max(40);

/** The query; `a` and `b` come together or not at all (the route answers 422 naming the missing one). */
export const compareQuerySchema = z
  .object({ a: machineCode.optional(), b: machineCode.optional(), asOf: figuresDay.optional() })
  .strict();
export type CompareQuery = z.infer<typeof compareQuerySchema>;

/** One machine's year so far: the domain's `PairYear`. */
export const pairYearSchema = z
  .object({
    machineId: z.string(),
    code: z.string(),
    category: z.string().nullable(),
    cell: z.string().nullable(),
    age: z.number().nullable(),
    count: z.number().int().nonnegative(),
    hours: z.number().nonnegative(),
    plannedHours: z.number().nonnegative(),
    causes: z.array(
      z
        .object({
          code: z.string(),
          count: z.number().int().nonnegative(),
          hours: z.number().nonnegative(),
        })
        .strict(),
    ),
    weekly: z.array(z.number().nonnegative()).length(12),
    last: z
      .object({ count: z.number().int().nonnegative(), hours: z.number().nonnegative() })
      .strict(),
  })
  .strict();
export type PairYearReply = z.infer<typeof pairYearSchema>;

/**
 * The reply. A plant with no comparison: `pair` and `years` null, `options` empty, `figure.value` null. `rate` is the
 * profile's `mmThroughput` (rupees a machine hour) for heads and admin, null for everyone else; for them the checkup
 * table also leaves out its two "Spares cost" rows.
 */
/**
 * The request header an app sends when it can take a `stale: true` Compare reply (ADR 0271). Without it the server
 * waits for the fresh load, so an app from before that change, whose reply schema is strict, never sees the field.
 */
export const STALE_OK_HEADER = 'x-uptimo-stale-ok';

/**
 * The request header an app sends when it draws the machine-type picker (Bhavin, 23 Dec). Without it the reply has no
 * `kinds`, so an app from before that change, whose reply schema is strict, never sees the field.
 */
export const KINDS_OK_HEADER = 'x-uptimo-compare-kinds';

/** One machine type the picker offers: its name and its machines' codes, worst age-adjusted health first. */
export const compareKindSchema = z
  .object({ name: z.string(), codes: z.array(z.string()) })
  .strict();

export const compareReplySchema = z
  .object({
    asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    pair: z.object({ a: z.string(), b: z.string() }).strict().nullable(),
    options: z.array(z.string()),
    /** Every machine type with its machines, for the type picker; only when asked with `KINDS_OK_HEADER`. */
    kinds: z.array(compareKindSchema).optional(),
    figure: figureReplySchema,
    years: z.tuple([pairYearSchema, pairYearSchema]).nullable(),
    rate: z.number().nullable(),
    /** Answered from the plant's load before the latest write; the new load is on its way (ADR 0271). */
    stale: z.literal(true).optional(),
  })
  .strict();
export type CompareReply = z.infer<typeof compareReplySchema>;
