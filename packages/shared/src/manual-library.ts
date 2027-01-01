import { z } from 'zod';

/**
 * The manual library (ADR 0166): passages found by code, words or meaning and shown word for word with their page;
 * the reading check an admin does page by page; the plant's word pairs; withheld passages.
 */

/** What a manual covers (ADR 0166). A model keeps one manual of each kind; a newer one of the same kind replaces it. */
export const MANUAL_KINDS = [
  'troubleshooting',
  'electrical',
  'operation',
  'maintenance',
  'parts',
  'other',
] as const;
export type ManualKind = (typeof MANUAL_KINDS)[number];

export const MANUAL_ROW_KINDS = ['passage', 'alarm', 'signal'] as const;
export const MANUAL_FOUND_BY = ['code', 'words', 'meaning'] as const;

/** One passage or alarm/signal row, word for word as read from its page. */
export const manualHitSchema = z
  .object({
    id: z.guid(),
    documentId: z.guid(),
    title: z.string(),
    page: z.number().int().min(1),
    kind: z.enum(MANUAL_ROW_KINDS),
    code: z.string().nullable(),
    section: z.string().nullable(),
    text: z.string(),
    by: z.array(z.enum(MANUAL_FOUND_BY)),
    /** How close in meaning, 0 to 1, when meaning search found it. */
    similarity: z.number().nullable(),
    /** Whether the page has a picture to open. */
    picture: z.boolean(),
  })
  .strict();
export type ManualHit = z.infer<typeof manualHitSchema>;

/**
 * `found` is false when nothing in the machine's manuals matches well enough: "Not in the manuals" (the closest rows
 * are still listed under `hits` for anyone who wants to look). `manuals` is how many ready manuals were searched.
 */
export const manualSearchReplySchema = z
  .object({
    found: z.boolean(),
    manuals: z.number().int().min(0),
    meaning: z.boolean(),
    hits: z.array(manualHitSchema).max(12),
  })
  .strict();
export type ManualSearchReply = z.infer<typeof manualSearchReplySchema>;

export const manualSearchQuerySchema = z.object({ q: z.string().trim().min(2).max(500) }).strict();

/** A ticket's alarm line and the manual rows for its problem, with no AI. */
export const ticketManualReplySchema = z
  .object({
    alarms: z.array(manualHitSchema).max(4),
    search: manualSearchReplySchema,
  })
  .strict();
export type TicketManualReply = z.infer<typeof ticketManualReplySchema>;

export const MANUAL_PAGE_KINDS = ['text', 'scan', 'drawing', 'blank'] as const;
export const MANUAL_PAGE_STATUSES = ['ok', 'check', 'checked'] as const;

export const manualPageInfoSchema = z
  .object({
    page: z.number().int().min(1),
    kind: z.enum(MANUAL_PAGE_KINDS),
    rotation: z.number().int(),
    confidence: z.number().nullable(),
    codes: z.array(z.string()),
    /** Codes only the main reader saw: look at the picture before trusting them. */
    unsure: z.array(z.string()),
    status: z.enum(MANUAL_PAGE_STATUSES),
    checkedAt: z.string().datetime({ offset: true }).nullable(),
    withheld: z.boolean(),
  })
  .strict();
export type ManualPageInfo = z.infer<typeof manualPageInfoSchema>;
/**
 * A page the reader ran out of time on: kept as a scan with confidence 0 and no text, waiting for someone to type it
 * from the paper manual (the server's UNREAD_PAGE).
 */
export const isUnreadPage = (page: Pick<ManualPageInfo, 'kind' | 'confidence'>): boolean =>
  page.kind === 'scan' && page.confidence === 0;
export const manualPagesReplySchema = z.object({ pages: z.array(manualPageInfoSchema) }).strict();

/** One page's text as read, for an admin to compare with the picture and correct. */
export const manualPageTextSchema = z
  .object({ page: z.number().int().min(1), text: z.string() })
  .strict();

/** Marks a page checked; `text`, when given, replaces what the reader read (the manual is searched again). */
export const manualPageCheckBodySchema = z
  .object({ text: z.string().max(200_000).optional() })
  .strict();

const wordPairsSchema = z
  .record(z.string().trim().min(2).max(80), z.string().trim().min(2).max(80))
  .refine((w) => Object.keys(w).length <= 300, { message: 'at most 300 word pairs' });

/** Changes to a manual an admin makes: title, kind, models served, and its word pairs (manual word -> plant word). */
export const manualPatchBodySchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    kind: z.enum(MANUAL_KINDS).optional(),
    models: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
    words: wordPairsSchema.optional(),
  })
  .strict();
export type ManualPatchBody = z.infer<typeof manualPatchBodySchema>;

export const manualWordsReplySchema = z
  .object({ words: z.record(z.string(), z.string()) })
  .strict();

/** A withheld row, for an admin to read and, if it is safe, release. */
export const manualWithheldReplySchema = z
  .object({ rows: z.array(manualHitSchema.omit({ by: true, similarity: true })) })
  .strict();
export const manualRowBodySchema = z.object({ withheld: z.boolean() }).strict();
