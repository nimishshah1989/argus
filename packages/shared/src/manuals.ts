import { z } from 'zod';

/**
 * Machine manuals that answer floor questions (ADR 0165). A manual belongs to a make and model, or to one machine.
 * Answers come only from its passages: every item names the manual, page and exact words it rests on.
 */

/** The largest manual PDF kept (the database holds it until files move to S3). */
export const MANUAL_MAX_BYTES = 50 * 1024 * 1024;
export const MANUAL_STATUSES = ['reading', 'ready', 'failed'] as const;
export type ManualStatus = (typeof MANUAL_STATUSES)[number];

export const manualSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string(),
    make: z.string().nullable(),
    model: z.string().nullable(),
    machineId: z.string().uuid().nullable(),
    status: z.enum(MANUAL_STATUSES),
    /** Why reading failed, in plain words; null otherwise. */
    problem: z.string().nullable(),
    pages: z.number().int().min(0),
    /** Pages with text. The rest are scans, which are not read in this step. */
    textPages: z.number().int().min(0),
    replaced: z.boolean(),
    uploadedAt: z.string().datetime({ offset: true }),
  })
  .strict();
export type Manual = z.infer<typeof manualSchema>;
export const manualListSchema = z.object({ manuals: z.array(manualSchema) }).strict();
export type ManualList = z.infer<typeof manualListSchema>;

/** Query of `POST /api/v1/manuals` (the body is the PDF itself). */
export const manualUploadQuerySchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    make: z.string().trim().min(1).max(80).optional(),
    model: z.string().trim().min(1).max(80).optional(),
    machineId: z.string().uuid().optional(),
  })
  .strict()
  .refine((q) => q.machineId !== undefined || (q.make !== undefined && q.model !== undefined), {
    message: 'name the make and model, or one machine',
    path: ['model'],
  });
export type ManualUploadQuery = z.infer<typeof manualUploadQuerySchema>;

/** One point of an answer, tied to the page it rests on. */
export const manualPointSchema = z
  .object({
    text: z.string(),
    documentId: z.string().uuid(),
    title: z.string(),
    page: z.number().int().min(1),
    quote: z.string(),
  })
  .strict();
export type ManualPoint = z.infer<typeof manualPointSchema>;
export const manualPageSchema = z
  .object({ documentId: z.string().uuid(), title: z.string(), page: z.number().int().min(1) })
  .strict();
export type ManualPage = z.infer<typeof manualPageSchema>;

/**
 * Stored in `ai_suggestion.output` for features 'manual_answer' and 'manual_hint'. `found` is false when no point
 * survived the page check; `closest` are the best-matching pages either way, set by code.
 */
export const manualAnswerOutputV1Schema = z
  .object({
    v: z.literal(1),
    found: z.boolean(),
    safety: z.array(manualPointSchema).max(5),
    steps: z.array(manualPointSchema).max(8),
    closest: z.array(manualPageSchema).max(3),
  })
  .strict();
export type ManualAnswerOutputV1 = z.infer<typeof manualAnswerOutputV1Schema>;

/**
 * Where an answer stands. `none`: nothing asked or no manual; `pending`: being answered; `failed`: no answer came;
 * `ready`: `answer` is set. `sample` is true when the test provider wrote it (no AI key on this server).
 */
export const MANUAL_ANSWER_STATES = ['none', 'pending', 'failed', 'ready'] as const;
export const manualAnswerReplySchema = z
  .object({
    state: z.enum(MANUAL_ANSWER_STATES),
    answer: manualAnswerOutputV1Schema.extend({ sample: z.boolean() }).strict().nullable(),
  })
  .strict()
  .refine((r) => (r.state === 'ready') === (r.answer !== null), {
    message: 'answer is set exactly when state is ready',
    path: ['answer'],
  });
export type ManualAnswerReply = z.infer<typeof manualAnswerReplySchema>;

export const askManualBodySchema = z
  .object({
    question: z.string().trim().min(3).max(500),
    ticketId: z.string().uuid().optional(),
  })
  .strict();
export type AskManualBody = z.infer<typeof askManualBodySchema>;

export const manualQuestionSchema = z
  .object({
    id: z.string().uuid(),
    machineId: z.string().uuid(),
    ticketId: z.string().uuid().nullable(),
    question: z.string(),
    askedAt: z.string().datetime({ offset: true }),
    helped: z.boolean().nullable(),
    reply: manualAnswerReplySchema,
  })
  .strict();
export type ManualQuestion = z.infer<typeof manualQuestionSchema>;

export const manualHelpedBodySchema = z.object({ helped: z.boolean() }).strict();

const P = '/api/v1';

/** Reply schema of each manuals route, spread into `REPLY_SCHEMAS`; marking "helped" answers 204 with no body. */
export const MANUAL_REPLIES = {
  [`POST ${P}/manuals`]: manualSchema,
  [`GET ${P}/manuals`]: manualListSchema,
  [`GET ${P}/manuals/:id`]: manualSchema,
  [`POST ${P}/machines/:id/manual-questions`]: manualQuestionSchema,
  [`GET ${P}/machines/:id/manual-questions`]: z
    .object({ questions: z.array(manualQuestionSchema) })
    .strict(),
  [`GET ${P}/manual-questions/:id`]: manualQuestionSchema,
  [`PUT ${P}/manual-questions/:id/helped`]: null,
  [`GET ${P}/tickets/:id/manual-hint`]: manualAnswerReplySchema,
} as const;
