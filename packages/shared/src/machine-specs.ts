import { z } from 'zod';
import { isoDateTimeSchema } from './ticket-reply.js';

/**
 * A machine model's maker specs (ADR 0280): one sheet covers every machine of that model, so specs are kept per model
 * and a machine finds its model by its `model` text, matched loosely (`modelKey`). Every saved value was confirmed by
 * a person; a value nobody confirmed is not saved, and a value never entered is missing, never guessed.
 */

/** How a model holds its work: on a table or pallet (machining centres) or turning in a chuck (lathes, VTLs). */
export const ENVELOPES = ['table', 'turning'] as const;
export type Envelope = (typeof ENVELOPES)[number];

/** One spec the product knows: its unit, the envelope it belongs to (none: it says nothing about part size), text or a number. */
export interface SpecField {
  key: SpecKey;
  unit: 'mm' | 'kg' | 'rpm' | 'kW' | 'nos' | '';
  envelope: Envelope | null;
  text?: true;
}

export const SPEC_KEYS = [
  'xTravel',
  'yTravel',
  'zTravel',
  'tableLength',
  'tableWidth',
  'tableLoad',
  'spindleToTable',
  'swingDiameter',
  'turningDiameter',
  'turningLength',
  'chuckSize',
  'partWeight',
  'spindleSpeed',
  'spindleTaper',
  'spindlePower',
  'toolCount',
  'toolLength',
  'machineWeight',
] as const;
export type SpecKey = (typeof SPEC_KEYS)[number];

/** The specs in the order a sheet and the form list them. */
export const SPEC_FIELDS: readonly SpecField[] = [
  { key: 'xTravel', unit: 'mm', envelope: 'table' },
  { key: 'yTravel', unit: 'mm', envelope: 'table' },
  { key: 'zTravel', unit: 'mm', envelope: 'table' },
  { key: 'tableLength', unit: 'mm', envelope: 'table' },
  { key: 'tableWidth', unit: 'mm', envelope: 'table' },
  { key: 'tableLoad', unit: 'kg', envelope: 'table' },
  { key: 'spindleToTable', unit: 'mm', envelope: 'table' },
  { key: 'swingDiameter', unit: 'mm', envelope: 'turning' },
  { key: 'turningDiameter', unit: 'mm', envelope: 'turning' },
  { key: 'turningLength', unit: 'mm', envelope: 'turning' },
  { key: 'chuckSize', unit: 'mm', envelope: 'turning' },
  { key: 'partWeight', unit: 'kg', envelope: 'turning' },
  { key: 'spindleSpeed', unit: 'rpm', envelope: null },
  { key: 'spindleTaper', unit: '', envelope: null, text: true },
  { key: 'spindlePower', unit: 'kW', envelope: null },
  { key: 'toolCount', unit: 'nos', envelope: null },
  { key: 'toolLength', unit: 'mm', envelope: null },
  { key: 'machineWeight', unit: 'kg', envelope: null },
];

export const specFieldOf = (key: SpecKey): SpecField =>
  SPEC_FIELDS.find((field) => field.key === key) as SpecField;

/**
 * A model name as matching reads it: capitals, with spaces, dashes, dots, slashes and underscores dropped, so
 * "VX 800", "VX-800" and "vx800" are one model. Blank reads as blank (no model on record).
 */
export function modelKey(raw: string | null | undefined): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[\s\-._/\\]+/g, '');
}

const specValueSchema = z.union([
  z.number().positive().max(1_000_000),
  z.string().trim().min(1).max(40),
]);

/** One saved value: who confirmed it, when, and the sheet it was read from (none when it was typed). */
export const storedSpecSchema = z
  .object({
    value: specValueSchema,
    confirmedBy: z.string().nullable(),
    confirmedAt: isoDateTimeSchema,
    source: z
      .union([
        z.object({ fileName: z.string(), page: z.number().int().positive() }).strict(),
        /** Found online and approved (ADR 0380): the page and how much it is worth. */
        z.object({ url: z.string(), kind: z.enum(['maker', 'dealer', 'other']) }).strict(),
      ])
      .nullable(),
  })
  .strict();
export type StoredSpec = z.infer<typeof storedSpecSchema>;

export const machineModelSchema = z
  .object({
    key: z.string(),
    name: z.string(),
    make: z.string().nullable(),
    envelope: z.enum(ENVELOPES),
    /** Other spellings of the model the plant uses, matched as keys too. */
    aliases: z.array(z.string()),
    specs: z.partialRecord(z.enum(SPEC_KEYS), storedSpecSchema),
    updatedAt: isoDateTimeSchema,
  })
  .strict();
export type MachineModel = z.infer<typeof machineModelSchema>;

const nameSchema = z.string().trim().min(1).max(80);

/** Save a model: each value in `specs` is one the person confirmed; null clears a value; an absent key is kept. */
export const machineModelBodySchema = z
  .object({
    name: nameSchema,
    make: z.string().trim().max(80).nullable(),
    envelope: z.enum(ENVELOPES),
    aliases: z.array(nameSchema).max(20),
    specs: z.partialRecord(
      z.enum(SPEC_KEYS),
      z
        .object({
          value: specValueSchema.nullable(),
          /** The sheet the value was read from, or the page it was found on (ADR 0380); null when it was typed. */
          source: z
            .union([
              z
                .object({
                  fileName: z.string().trim().min(1).max(200),
                  page: z.number().int().positive().max(2000),
                })
                .strict(),
              z
                .object({
                  url: z.url({ protocol: /^https?$/ }).max(500),
                  kind: z.enum(['maker', 'dealer', 'other']),
                })
                .strict(),
            ])
            .nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type MachineModelBody = z.infer<typeof machineModelBodySchema>;

/** A machine as the capacity page reads it: its own facts and the model its `model` text matched (null: none yet). */
export const capacityMachineSchema = z
  .object({
    id: z.guid(),
    code: z.string(),
    category: z.string().nullable(),
    model: z.string().nullable(),
    modelKey: z.string().nullable(),
    status: z.enum(['active', 'idle']),
    /** Stopped now: an open breakdown on it. */
    stopped: z.boolean(),
  })
  .strict();
export type CapacityMachine = z.infer<typeof capacityMachineSchema>;

/**
 * The size a model takes, from its specs: on a table, the X and Y travel, the table load and (when the sheet gives
 * it) the most room between spindle nose and table; turning, the largest diameter and length and (when given) the
 * heaviest part. A model missing any of the first ones has no size yet.
 */
export const sizeSchema = z.discriminatedUnion('envelope', [
  z
    .object({
      envelope: z.literal('table'),
      x: z.number(),
      y: z.number(),
      load: z.number(),
      height: z.number().nullable(),
    })
    .strict(),
  z
    .object({
      envelope: z.literal('turning'),
      diameter: z.number(),
      length: z.number(),
      weight: z.number().nullable(),
    })
    .strict(),
]);
export type Size = z.infer<typeof sizeSchema>;

/** One size of one kind of machine: the models that share it, their machines and their hours lost. */
export const sizeStepSchema = z
  .object({
    /** The plant's own kind of machine (its category); blank when the machine has none. */
    category: z.string(),
    size: sizeSchema,
    models: z.array(z.string()),
    machineIds: z.array(z.guid()),
    /** Machines of this kind whose specs cover this size: they can take a part this big. */
    ableIds: z.array(z.guid()),
    availableHours: z.number(),
    breakdownHours: z.number(),
    pmHours: z.number(),
  })
  .strict();
export type SizeStep = z.infer<typeof sizeStepSchema>;

/** An open breakdown and how many other running machines of its kind could take its largest parts. */
export const stoppedMachineSchema = z
  .object({
    ticketId: z.guid(),
    ref: z.string(),
    machineId: z.guid(),
    reportedAt: isoDateTimeSchema,
    /** Running machines of its kind whose specs cover its size; null when its own specs are missing. */
    backupIds: z.array(z.guid()).nullable(),
  })
  .strict();
export type StoppedMachine = z.infer<typeof stoppedMachineSchema>;

export const CAPACITY_MONTHS = [1, 3, 12] as const;
export const capacityQuerySchema = z
  .object({ months: z.enum(['1', '3', '12']).optional() })
  .strict();

export const capacityReplySchema = z
  .object({
    asOf: z.string(),
    from: z.string(),
    months: z.number().int(),
    models: z.array(machineModelSchema),
    machines: z.array(capacityMachineSchema),
    steps: z.array(sizeStepSchema),
    stopped: z.array(stoppedMachineSchema),
    may: z.object({ edit: z.boolean() }).strict(),
  })
  .strict();
export type CapacityReply = z.infer<typeof capacityReplySchema>;

/** A PDF kept on a machine of the model, which its sheet may be read from. */
export const modelSheetSchema = z
  .object({ fileId: z.guid(), name: z.string(), machineId: z.guid(), machineCode: z.string() })
  .strict();

export const machineModelPageSchema = z
  .object({
    model: machineModelSchema.nullable(),
    /** The name the plant's machines spell this model with, when there is no saved model yet. */
    name: z.string(),
    machines: z.array(capacityMachineSchema),
    sheets: z.array(modelSheetSchema),
    may: z.object({ edit: z.boolean() }).strict(),
  })
  .strict();
export type MachineModelPage = z.infer<typeof machineModelPageSchema>;

export const SHEET_PROBLEMS = ['notPdf', 'scan', 'modelNotFound', 'nothingRead'] as const;
export type SheetProblem = (typeof SHEET_PROBLEMS)[number];

export const readSheetBodySchema = z.object({ machineId: z.guid(), fileId: z.guid() }).strict();

/** One value read off a sheet: never saved until a person confirms it. `line` is the sheet's own words for it. */
export const sheetProposalSchema = z
  .object({
    key: z.enum(SPEC_KEYS),
    value: specValueSchema,
    page: z.number().int().positive(),
    line: z.string(),
  })
  .strict();
export type SheetProposal = z.infer<typeof sheetProposalSchema>;

export const readSheetReplySchema = z
  .object({
    fileName: z.string(),
    proposals: z.array(sheetProposalSchema),
    /**
     * Why nothing could be read: not a PDF, a scan (pictures only: typed in by hand, never sent anywhere, ADR 0007),
     * the model's name is nowhere on the sheet, or no spec the product knows was found. Null when something was read.
     */
    problem: z.enum(SHEET_PROBLEMS).nullable(),
  })
  .strict();
export type ReadSheetReply = z.infer<typeof readSheetReplySchema>;

const P = '/api/v1';

/** Reply schema of each capacity route, spread into `REPLY_SCHEMAS`. */
export const CAPACITY_REPLIES = {
  [`GET ${P}/capacity`]: capacityReplySchema,
  [`GET ${P}/machine-models/:key`]: machineModelPageSchema,
  [`PUT ${P}/machine-models/:key`]: machineModelSchema,
  [`DELETE ${P}/machine-models/:key`]: z.object({ ok: z.literal(true) }).strict(),
  [`POST ${P}/machine-models/:key/read`]: readSheetReplySchema,
} as const;
