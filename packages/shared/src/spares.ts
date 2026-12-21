import { z } from 'zod';
import { SPARE_OVERRIDE_REASONS } from './work-model.js';

/**
 * The spares module's requests and replies (ADR 0090): the spare list and picker, a job's spare lines, the stock file
 * coming in, the consumption file going out, the storekeeper's queue, the critical list and the analysis.
 */
const id = z.string().uuid();
const when = z.string();
const amount = z.number().nonnegative();
/** Whether a number has at most three decimals. The thousandfold is rounded first: 68376362.291 * 1000 is not whole. */
const threeDecimals = (v: number): boolean => Number.isInteger(Number((v * 1000).toFixed(6)));
/** A quantity: at least 0.001 (anything smaller is zero in the column), at most three decimals. */
export const spareQtySchema = z
  .number()
  .min(0.001)
  .max(99_999_999)
  .refine(threeDecimals, 'At most three decimals');
/** A minimum to keep: a quantity, or zero. */
export const spareMinQtySchema = z
  .number()
  .nonnegative()
  .max(99_999_999)
  .refine(threeDecimals, 'At most three decimals');

export const SPARES_UPLOAD_MAX_BYTES = 8 * 1024 * 1024;

export const spareSchema = z
  .object({
    id,
    code: z.string(),
    name: z.string(),
    nameGu: z.string().nullable(),
    nameHi: z.string().nullable(),
    unit: z.string(),
    critical: z.boolean(),
    /** A supervisor has answered the critical question, yes or no. */
    criticalDecided: z.boolean(),
    aliases: z.array(z.string()),
    minQty: amount.nullable(),
    unitCost: amount.nullable(),
    /** The figure of the last stock file and when it was taken; null when no file has named the spare. */
    fileQty: amount.nullable(),
    fileAsOf: when.nullable(),
    /** The file's figure minus the lines since; may be below zero after an override; null when unknown. */
    stockNow: z.number().nullable(),
    low: z.boolean(),
    /** A typed name that still waits for the storekeeper. */
    pending: z.boolean(),
    active: z.boolean(),
  })
  .strict();
export type Spare = z.infer<typeof spareSchema>;

export const SPARE_FILTERS = ['all', 'low', 'critical', 'pending'] as const;
export type SpareFilter = (typeof SPARE_FILTERS)[number];

export const spareListReplySchema = z
  .object({
    spares: z.array(spareSchema),
    counts: z
      .object({ all: z.number(), low: z.number(), critical: z.number(), pending: z.number() })
      .strict(),
    /** When the newest stock file was taken, null when none was ever loaded. */
    stockAsOf: when.nullable(),
  })
  .strict();
export type SpareListReply = z.infer<typeof spareListReplySchema>;

const optionalText = (max: number) => z.string().trim().min(1).max(max).nullable();

export const spareCreateSchema = z
  .object({
    code: z.string().trim().min(1).max(60),
    name: z.string().trim().min(1).max(200),
    unit: z.string().trim().min(1).max(20).default('nos'),
    minQty: spareMinQtySchema.nullable().default(null),
  })
  .strict();

export const sparePatchSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    nameGu: optionalText(200),
    nameHi: optionalText(200),
    unit: z.string().trim().min(1).max(20),
    minQty: spareMinQtySchema.nullable(),
    aliases: z.array(z.string().trim().min(1).max(120)).max(50),
    active: z.boolean(),
  })
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to change');

export const spareReplySchema = z.object({ spare: spareSchema }).strict();

// A job's lines --------------------------------------------------------------------------------------------------------

export const spareLineSchema = z
  .object({
    id,
    ticketId: id,
    spareId: id,
    code: z.string(),
    name: z.string(),
    unit: z.string(),
    pending: z.boolean(),
    qty: z.number(),
    unitCost: amount.nullable(),
    issuedAt: when,
    issuedByPersonId: id.nullable(),
    /** When the line went to the stores in a consumption file. */
    sentAt: when.nullable(),
    voidedAt: when.nullable(),
    overrideReason: z.enum(SPARE_OVERRIDE_REASONS).nullable(),
  })
  .strict();
export type SpareLine = z.infer<typeof spareLineSchema>;

export const ticketSparesReplySchema = z.object({ lines: z.array(spareLineSchema) }).strict();
export type TicketSparesReply = z.infer<typeof ticketSparesReplySchema>;

/**
 * One spare used on a job: picked from the list (`spareId`) or typed because it is not in the list (`typedName`).
 * `id` is made by the phone, so a line sent twice on a bad network is written once.
 */
export const spareLineAddSchema = z
  .object({
    id: id.optional(),
    spareId: id.optional(),
    typedName: z.string().trim().min(1).max(200).optional(),
    qty: spareQtySchema,
    overrideReason: z.enum(SPARE_OVERRIDE_REASONS).optional(),
  })
  .strict()
  .refine((body) => (body.spareId === undefined) !== (body.typedName === undefined), {
    message: 'Pick a spare from the list or type its name',
    path: ['spareId'],
  });
export type SpareLineAdd = z.infer<typeof spareLineAddSchema>;

export const spareLineReplySchema = z.object({ line: spareLineSchema }).strict();

// The stock file -------------------------------------------------------------------------------------------------------

const heading = z.string().trim().min(1).max(200);
export const stockMappingSchema = z
  .object({
    code: heading,
    name: heading,
    stock: heading,
    unit: heading.optional(),
    minQty: heading.optional(),
    unitCost: heading.optional(),
  })
  .strict();
export type StockMappingBody = z.infer<typeof stockMappingSchema>;

export const stockUploadReplySchema = z
  .object({
    batchId: id,
    fileName: z.string().nullable(),
    headers: z.array(z.string()),
    /** The first rows under the headings, as text, so a person can see which column is which. */
    sample: z.array(z.array(z.string())),
    rowCount: z.number(),
    /** The columns offered: last time's, where this file has them. */
    mapping: stockMappingSchema.partial(),
    /** Set when last time's columns do not fit this file: the file is probably the wrong one. */
    problem: z.string().nullable(),
  })
  .strict();
export type StockUploadReply = z.infer<typeof stockUploadReplySchema>;

export const stockCheckSchema = z
  .object({
    mapping: stockMappingSchema,
    /** When the file was taken from SAP; left out, it is now. */
    asOf: z.string().datetime().optional(),
  })
  .strict();
export type StockCheckBody = z.infer<typeof stockCheckSchema>;

export const STOCK_ROW_STATES = ['new', 'changed', 'same', 'error'] as const;
export type StockRowState = (typeof STOCK_ROW_STATES)[number];
const stockCounts = z
  .object({ new: z.number(), changed: z.number(), same: z.number(), error: z.number() })
  .strict();

export const stockPreviewReplySchema = z
  .object({
    batchId: id,
    asOf: when,
    counts: stockCounts,
    /** Spares of the plant this file does not name: they keep their last figure. */
    notInFile: z.number(),
    /** Every row left out, then the first rows that load, 300 at most. */
    rows: z.array(
      z
        .object({
          row: z.number(),
          code: z.string(),
          name: z.string(),
          state: z.enum(STOCK_ROW_STATES),
          problem: z.string().nullable(),
          stock: z.number().nullable(),
          was: z.number().nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type StockPreviewReply = z.infer<typeof stockPreviewReplySchema>;

export const stockApplyReplySchema = z
  .object({ batchId: id, asOf: when, counts: stockCounts })
  .strict();

// The consumption file -------------------------------------------------------------------------------------------------

/** One consumption file: when it was made (its key), how many lines it holds, and the name it is saved under. */
export const consumptionFileReplySchema = z
  .object({ sentAt: when, lines: z.number(), fileName: z.string() })
  .strict();
export type ConsumptionFileReply = z.infer<typeof consumptionFileReplySchema>;

export const consumptionReplySchema = z
  .object({
    /** Lines not yet sent to the stores. */
    waiting: z.number(),
    files: z.array(consumptionFileReplySchema),
  })
  .strict();
export type ConsumptionReply = z.infer<typeof consumptionReplySchema>;

// The storekeeper's queue ----------------------------------------------------------------------------------------------

export const spareQueueReplySchema = z
  .object({
    names: z.array(
      z
        .object({
          spare: spareSchema,
          /** Lines on jobs that use this name. */
          lines: z.number(),
          /** Old reports that carry this spelling. */
          reports: z.number(),
          suggestions: z.array(
            z.object({ id, code: z.string(), name: z.string(), score: z.number() }).strict(),
          ),
        })
        .strict(),
    ),
  })
  .strict();
export type SpareQueueReply = z.infer<typeof spareQueueReplySchema>;

export const spareMergeSchema = z.object({ intoSpareId: id }).strict();
export const spareAcceptSchema = z
  .object({
    code: z.string().trim().min(1).max(60),
    name: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

// Critical spares ------------------------------------------------------------------------------------------------------

export const criticalReplySchema = z
  .object({
    candidates: z.array(
      z.object({ spare: spareSchema, jobs: z.number(), waits: z.number() }).strict(),
    ),
    list: z.array(spareSchema),
  })
  .strict();
export type CriticalReply = z.infer<typeof criticalReplySchema>;

export const criticalDecideSchema = z.object({ critical: z.boolean() }).strict();

// Analysis -------------------------------------------------------------------------------------------------------------

const usedRow = z
  .object({
    key: z.string(),
    label: z.string(),
    jobs: z.number(),
    lines: z.number(),
    cost: amount.nullable(),
  })
  .strict();

export const sparesAnalysisReplySchema = z
  .object({
    from: z.string(),
    to: z.string(),
    /** False when no line in the period has a price: the screen then shows no money at all. */
    hasCost: z.boolean(),
    totals: z.object({ jobs: z.number(), lines: z.number(), cost: amount.nullable() }).strict(),
    bySpare: z.array(usedRow.extend({ qty: z.number(), unit: z.string() }).strict()),
    byMachine: z.array(usedRow),
    byProblem: z.array(usedRow),
    waiting: z
      .object({
        jobs: z.number(),
        minutes: z.number(),
        byMachine: z.array(
          z
            .object({ key: z.string(), label: z.string(), jobs: z.number(), minutes: z.number() })
            .strict(),
        ),
      })
      .strict(),
  })
  .strict();
export type SparesAnalysisReply = z.infer<typeof sparesAnalysisReplySchema>;

/** A day of the calendar: 2026-02-30 and 2026-13-01 have the shape of a date and are not one. */
const calendarDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((day) => {
    const date = new Date(`${day}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
  }, 'Not a day of the calendar');

export const sparesPeriodSchema = z
  .object({ from: calendarDay, to: calendarDay })
  .strict()
  .refine((p) => p.from <= p.to, 'The period ends before it starts');
