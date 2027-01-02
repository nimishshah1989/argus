import { z } from 'zod';
import {
  MANUAL_KINDS,
  manualPagesReplySchema,
  manualPageTextSchema,
  manualSearchReplySchema,
  manualWithheldReplySchema,
  ticketManualReplySchema,
} from './manual-library.js';
import { manualCardSchema } from './repair-cards.js';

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
    id: z.guid(),
    title: z.string(),
    make: z.string().nullable(),
    model: z.string().nullable(),
    machineId: z.guid().nullable(),
    status: z.enum(MANUAL_STATUSES),
    /** Why reading failed, in plain words; null otherwise. */
    problem: z.string().nullable(),
    pages: z.number().int().min(0),
    /** Pages with text. The rest are scans, which are not read in this step. */
    textPages: z.number().int().min(0),
    replaced: z.boolean(),
    uploadedAt: z.string().datetime({ offset: true }),
    /** ADR 0166: the kind, and the machine models it serves (model keys, "FMH500"). */
    kind: z.enum(MANUAL_KINDS).nullable(),
    models: z.array(z.string()),
    /** Pages read so far while `status` is reading, or while a ready manual is read again. */
    pagesRead: z.number().int().min(0),
    /** ADR 0473: a ready manual whose pages are being read again; mechanics keep using it meanwhile. */
    readingAgain: z.boolean(),
    /** ADR 0473: the reader stored its pages, so the manual can be read again (false for a text PDF). */
    scanned: z.boolean(),
    /** Pages where the two readers disagree on a code, or the reading is unsure: a person checks them. */
    pagesToCheck: z.number().int().min(0),
    checkedAt: z.string().datetime({ offset: true }).nullable(),
    /** Passages never shown or sent to the AI, because they tell how to switch off a guard or interlock. */
    withheld: z.number().int().min(0),
    /** Alarm and signal rows found by their code. */
    codeRows: z.number().int().min(0),
    /** True once every passage can be found by meaning (any language); words and codes work before that. */
    meaningSearch: z.boolean(),
    /** The plant's word pairs for this manual: manual word -> the word the plant uses. */
    words: z.record(z.string(), z.string()),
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
    machineId: z.guid().optional(),
    /** ADR 0166: the machine models it serves, comma separated ("FMH 500,FMH 630"). */
    models: z
      .string()
      .trim()
      .max(600)
      .refine((v) => v.split(',').every((m) => /[A-Za-z0-9]/.test(m) && m.trim().length <= 80), {
        message: 'name each model in at most 80 letters',
      })
      .optional(),
    kind: z.enum(MANUAL_KINDS).optional(),
  })
  .strict()
  .refine(
    (q) =>
      q.machineId !== undefined ||
      q.models !== undefined ||
      (q.make !== undefined && q.model !== undefined),
    { message: 'name the machine models, the make and model, or one machine', path: ['model'] },
  );
export type ManualUploadQuery = z.infer<typeof manualUploadQuerySchema>;

/** One point of an answer, tied to the page it rests on. */
export const manualPointSchema = z
  .object({
    text: z.string(),
    documentId: z.guid(),
    title: z.string(),
    page: z.number().int().min(1),
    quote: z.string(),
  })
  .strict();
export type ManualPoint = z.infer<typeof manualPointSchema>;
export const manualPageSchema = z
  .object({ documentId: z.guid(), title: z.string(), page: z.number().int().min(1) })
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
    steps: z.array(manualPointSchema).max(10),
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
    ticketId: z.guid().optional(),
  })
  .strict();
export type AskManualBody = z.infer<typeof askManualBodySchema>;

export const manualQuestionSchema = z
  .object({
    id: z.guid(),
    machineId: z.guid(),
    ticketId: z.guid().nullable(),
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
  // ADR 0166: the library.
  [`PATCH ${P}/manuals/:id`]: manualSchema,
  [`GET ${P}/machines/:id/manual-search`]: manualSearchReplySchema,
  [`GET ${P}/tickets/:id/manual-search`]: ticketManualReplySchema,
  [`GET ${P}/manuals/:id/pages`]: manualPagesReplySchema,
  [`GET ${P}/manuals/:id/pages/:page`]: manualPageTextSchema,
  [`GET ${P}/manuals/:id/pages/:page/picture`]: null,
  [`PUT ${P}/manuals/:id/pages/:page/check`]: manualPageTextSchema,
  [`GET ${P}/manuals/:id/withheld`]: manualWithheldReplySchema,
  [`PUT ${P}/manual-rows/:id`]: null,
  // ADR 0167: repair cards.
  [`GET ${P}/manual-cards/:id`]: manualCardSchema,
  [`PUT ${P}/manual-cards/:id/check`]: manualCardSchema,
  // ADR 0473: read a manual again, keeping words and checks.
  [`POST ${P}/manuals/:id/read-again`]: manualSchema,
} as const;
