import { z } from 'zod';
import { calendarDay } from './plant-settings.js';
import { PM_OCCURRENCE_STAGES } from './pm-occurrence.js';
import { isoDateTimeSchema } from './ticket-reply.js';

/**
 * Production's requests on a planned PM (ADR 0316, Bhaven's PM11): production writes one from the Floor before or
 * while the PM is done ("check the coolant leak"), maintenance answers it on the job's checklist, and both print on
 * the PM report.
 */

const id = z.guid();

/** The PMs the Floor lists ahead, in days from today; and how long a finished PM stays, to show answers. */
export const PM_UPCOMING_DAYS = 30;
export const PM_FINISHED_DAYS = 14;
/** A finished PM whose machine production has not taken back stays longer, up to this many days. */
export const PM_HANDOVER_DAYS = 90;
/** The most requests one PM holds. */
export const PM_REQUESTS_MAX = 20;
export const PM_REQUEST_TEXT_MAX = 500;

const words = z.string().trim().min(1).max(PM_REQUEST_TEXT_MAX);

/** `POST /pm/occurrences/:id/requests` */
export const pmRequestCreateSchema = z.object({ text: words }).strict();
/** `PUT /pm/occurrences/:id/requests/:requestId`: maintenance's answer. */
export const pmRequestAnswerSchema = z.object({ answer: words }).strict();

/** `GET /pm/requests`: one PM's requests, asked for by its job or by its date. */
export const pmRequestsQuerySchema = z
  .object({ ticketId: id.optional(), occurrenceId: id.optional() })
  .strict()
  .refine((q) => (q.ticketId === undefined) !== (q.occurrenceId === undefined), {
    message: 'Give ticketId or occurrenceId, not both',
    path: ['ticketId'],
  });
export type PmRequestsQuery = z.infer<typeof pmRequestsQuerySchema>;

/** What `pm_occurrence.requests` holds, one entry per request: ids and words, never a person's name. */
export const pmStoredRequestSchema = z.object({
  id,
  text: z.string(),
  byPersonId: id,
  at: isoDateTimeSchema,
  answer: z.string().nullable(),
  answeredByPersonId: id.nullable(),
  answeredAt: isoDateTimeSchema.nullable(),
});
export type PmStoredRequest = z.infer<typeof pmStoredRequestSchema>;

export const pmRequestSchema = z
  .object({
    id,
    text: z.string(),
    /** Who wrote it, by name. */
    by: z.string(),
    at: isoDateTimeSchema,
    answer: z
      .object({ text: z.string(), by: z.string(), at: isoDateTimeSchema })
      .strict()
      .nullable(),
    /** This login may write the answer now, or change the one it has. */
    canAnswer: z.boolean(),
  })
  .strict();
export type PmRequest = z.infer<typeof pmRequestSchema>;

/**
 * Where the machine stands after its PM (ADR 0276 rule 5): maintenance has still to sign the report, production has
 * still to take the machine back, or it is taken back, by whom and when.
 */
export const pmHandoverSchema = z
  .object({
    ticketId: id,
    waitsFor: z.enum(['maintenance', 'production']).nullable(),
    taken: z.object({ by: z.string(), at: isoDateTimeSchema }).strict().nullable(),
    /** This login may sign for production now. */
    canTake: z.boolean(),
  })
  .strict();
export type PmHandover = z.infer<typeof pmHandoverSchema>;

/** One planned PM with its requests, as the Floor, the PM job and the PM date page read it. */
export const pmRequestItemSchema = z
  .object({
    id,
    machineId: id,
    machineCode: z.string(),
    cell: z.string().nullable(),
    planTitle: z.string(),
    /** The PM type's name (ADR 0278); absent on the full PM. */
    typeName: z.string().optional(),
    plannedOn: calendarDay,
    doneOn: calendarDay.nullable(),
    stage: z.enum(PM_OCCURRENCE_STAGES),
    /** Its job's status, once a job is raised: a raised job nobody has started still reads as scheduled. */
    jobStatus: z.string().optional(),
    /** This login may write a request on it now. */
    canAsk: z.boolean(),
    /** Null until its report is filed, and for a report filed before sign-off was in the app. */
    handover: pmHandoverSchema.nullable(),
    requests: z.array(pmRequestSchema),
  })
  .strict();
export type PmRequestItem = z.infer<typeof pmRequestItemSchema>;

/**
 * `GET /pm/upcoming`: the open PMs of the next days, late ones too, the lately finished ones, and the finished ones
 * whose machine production has not taken back, by day.
 */
export const pmUpcomingReplySchema = z
  .object({
    today: calendarDay,
    days: z.number().int(),
    /** The login's own cell, which the list keeps to; null shows every cell. */
    cell: z.string().nullable(),
    items: z.array(pmRequestItemSchema),
  })
  .strict();
export type PmUpcomingReply = z.infer<typeof pmUpcomingReplySchema>;

/** `item` is null for a PM job with no planned date (raised the old way): it has nowhere to keep a request. */
export const pmRequestsReplySchema = z.object({ item: pmRequestItemSchema.nullable() }).strict();
export type PmRequestsReply = z.infer<typeof pmRequestsReplySchema>;

export const PM_REQUEST_REPLIES: Record<string, z.ZodTypeAny> = {
  'GET /api/v1/pm/upcoming': pmUpcomingReplySchema,
  'GET /api/v1/pm/requests': pmRequestsReplySchema,
  'POST /api/v1/pm/occurrences/:id/requests': pmRequestItemSchema,
  'PUT /api/v1/pm/occurrences/:id/requests/:requestId': pmRequestItemSchema,
};
