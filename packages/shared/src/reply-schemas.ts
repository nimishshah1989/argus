import { z } from 'zod';
import { plantConfigSchema } from './config.js';
import { pmPlanForJobSchema } from './pm.js';
import { pmDraftReplySchema } from './pm-draft.js';
import { pmSignSlotSchema } from './pm-signoff.js';
import { lockoutSchema } from './lockout.js';
import { handbackSchema, slaPolicySchema, slaProjectionSchema } from './sla.js';
import { followUpSchema, taskParentSchema, taskRowSchema, taskSummarySchema } from './tasks.js';
import {
  escalationStateSchema,
  isoDateTimeSchema,
  storedReportSchema,
  ticketEventSchema,
  ticketIntervalSchema,
  ticketPersonSchema,
  ticketSchema,
} from './ticket-reply.js';

export const okReplySchema = z.object({ ok: z.literal(true) }).strict();
/** A failed background job as the admin's list shows it (ticket 78a). */
export const failedJobsReplySchema = z
  .object({
    items: z.array(
      z
        .object({
          id: z.string(),
          queue: z.string(),
          error: z.string(),
          attempts: z.number().int(),
          createdAt: isoDateTimeSchema,
          failedAt: isoDateTimeSchema.nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type FailedJobsReply = z.infer<typeof failedJobsReplySchema>;
export const devicesReplySchema = z
  .object({
    items: z.array(
      z
        .object({
          id: z.guid(),
          device: z.string().nullable(),
          current: z.boolean(),
          lastSeenAt: isoDateTimeSchema,
          createdAt: isoDateTimeSchema,
        })
        .strict(),
    ),
  })
  .strict();
export const healthReplySchema = z.union([
  z
    .object({
      status: z.literal('ok'),
      /** The git commit this server was built from; null when the deploy did not say. */
      commit: z.string().nullable(),
      /** Migration ledger rows against migration files in the image; null when unknown. */
      migrations: z
        .object({
          applied: z.number().int().nullable(),
          expected: z.number().int().nullable(),
        })
        .strict(),
    })
    .strict(),
  z.object({ status: z.literal('down'), db: z.boolean(), queue: z.boolean() }).strict(),
]);
/**
 * A ticket as every reply carries it: tickets' fields, then accountability's `sla`, `handback` and `canAcknowledge`
 * parts. `canAcknowledge` is about the person using the session: true only when they may acknowledge this ticket now.
 */
export const ticketReplySchema = ticketSchema
  .extend({
    sla: slaProjectionSchema.nullable(),
    handback: handbackSchema.nullable(),
    canAcknowledge: z.boolean(),
    /** Optional so a client that builds a reply by hand may leave it out; the server always sends it. */
    escalation: escalationStateSchema.optional(),
    lockout: lockoutSchema.nullable().optional(),
    /** On a ticket list, a closed ticket with a breakdown report: what the report says was done, by whom, and its downtime. */
    workDone: z
      .object({
        correctiveAction: z.string().nullable(),
        doneByPersonIds: z.array(z.string()),
        downtimeMin: z.number().int().nullable(),
      })
      .strict()
      .optional(),
    /** On a list row: the follow-up tasks left on this ticket that this login may see (Bhaven's note D9). */
    followUps: z.array(followUpSchema).optional(),
  })
  .strict();
export const stateReplySchema = z
  .object({
    open: z.array(ticketReplySchema),
    needReport: z.array(ticketReplySchema),
    now: isoDateTimeSchema,
  })
  .strict();
export const ticketPageSchema = z
  .object({ items: z.array(ticketReplySchema), nextCursor: z.string().nullable() })
  .strict();
/** `task` is set only when a close left a follow-up task: the new ticket's id and reference. */
export const commandReplySchema = z
  .object({
    ticket: ticketReplySchema,
    task: z.object({ id: z.string(), ref: z.string() }).strict().optional(),
  })
  .strict();
export const ticketDetailSchema = z
  .object({
    ticket: ticketReplySchema,
    events: z.array(ticketEventSchema),
    people: z.array(ticketPersonSchema),
    /** Follow-up tasks left from this ticket, oldest reference first; cancelled ones are not listed. */
    tasks: z.array(taskRowSchema),
    taskSummary: taskSummarySchema,
    /** Set when this ticket is itself a follow-up task: the breakdown it was left from. */
    parent: taskParentSchema.nullable(),
    intervals: z.array(ticketIntervalSchema),
    report: storedReportSchema.nullable(),
    /** A PM job's effective plan and checklist (49c); null on every other ticket. */
    pmPlan: pmPlanForJobSchema.nullable(),
    /** An open PM job's report as saved so far (ADR 0276); null when nothing is saved. Optional for hand-built replies. */
    pmDraft: pmDraftReplySchema.nullable().optional(),
    /** The places on a filed PM report this login may sign now (ADR 0276 rule 5); absent on any other ticket. */
    pmSignable: z.array(pmSignSlotSchema).optional(),
    /** A PM job: the people put on its planned date, whether or not they have worked on it. */
    pmPlannedPeople: z.array(z.guid()).optional(),
    /**
     * A breakdown's machine's average downtime per breakdown (the engine's MTTR in minutes) over the year before it was
     * reported; null when the ticket is not a breakdown on a machine or the machine has no breakdown to average.
     * Optional so a client that builds a reply by hand may leave it out; the server always sends it.
     */
    machineAverage: z
      .object({ downtimeMin: z.number(), breakdowns: z.number().int() })
      .strict()
      .nullable()
      .optional(),
  })
  .strict();
/** `/config`: plant's fields, then accountability's `slaPolicies` part, then the fingerprint. */
export const configReplySchema = plantConfigSchema
  .extend({ slaPolicies: z.array(slaPolicySchema.strict()), fp: z.string() })
  .strict();
export const configSameSchema = z.object({ same: z.literal(true), fp: z.string() }).strict();

/** `/state/crew`: who is on each working or paused ticket now, in which crew role, earliest joiner first. */
export const crewReplySchema = z
  .object({
    items: z.array(
      z
        .object({
          ticketId: z.string(),
          personId: z.string(),
          role: z.enum(['primary', 'support']),
          joinedAt: isoDateTimeSchema,
        })
        .strict(),
    ),
  })
  .strict();
export type Crew = z.infer<typeof crewReplySchema>;
/** `/tickets/recent-codes`: the codes this login wrote on its latest reports, newest first, at most 5 of each. */
export const recentCodesReplySchema = z
  .object({
    breakdownCategory: z.array(z.string()).max(5),
    failureComponent: z.array(z.string()).max(5),
  })
  .strict();
export type RecentCodes = z.infer<typeof recentCodesReplySchema>;

export type Ticket = z.infer<typeof ticketReplySchema>;
export type State = z.infer<typeof stateReplySchema>;
export type TicketPage = z.infer<typeof ticketPageSchema>;
export type CommandReply = z.infer<typeof commandReplySchema>;
export type TicketDetail = z.infer<typeof ticketDetailSchema>;
export type Config = z.infer<typeof configReplySchema>;
