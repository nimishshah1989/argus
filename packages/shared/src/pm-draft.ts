import { z } from 'zod';
import { isoDateTimeSchema } from './ticket-reply.js';
import { pmNotesSchema, pmSectionCommentsSchema } from './ticket.js';

/**
 * A PM job's report as it is being filled (ADR 0276 rule 4). `PUT /api/v1/tickets/:id/pm-draft` saves the whole draft
 * each time; it never closes the job and never checks it against the plan (the close does that). A draft is kept on
 * the open job only: the close stores the finished report and clears it.
 */
export const pmDraftWriteSchema = z
  .object({
    undone: z.array(z.string().min(1).max(200)).max(500).default([]),
    readings: z.record(z.string().min(1).max(120), z.number().finite()).default({}),
    notes: pmNotesSchema.default({}),
    sectionComments: pmSectionCommentsSchema.default({}),
    comments: z.string().max(4000).nullable().default(null),
    undoneReason: z.string().max(1000).nullable().default(null),
  })
  .strict();
export type PmDraftWrite = z.infer<typeof pmDraftWriteSchema>;

/** The saved draft as the job's detail carries it: the draft and who saved it last, when. */
export const pmDraftReplySchema = z
  .object({
    undone: z.array(z.string()),
    readings: z.record(z.string(), z.number()),
    notes: z.record(z.string(), z.string()),
    sectionComments: z.record(z.string(), z.string()),
    comments: z.string().nullable(),
    /** Absent on a draft saved before the reason was asked for. */
    undoneReason: z.string().nullable().optional(),
    savedAt: isoDateTimeSchema,
    savedByPersonId: z.string().nullable(),
  })
  .strict();
export type PmDraftReply = z.infer<typeof pmDraftReplySchema>;
