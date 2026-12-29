import { z } from 'zod';
import { criticalitySchema } from './config.js';
import { blank, dropBlanks, flag, num } from './form.js';
import { clock, code, day, id, name, nullableId, sort, text } from './plant-settings-fields.js';

/**
 * Contracts for the plant-settings screens (tickets 22 and 23): machines, segments, groups, shifts,
 * the lists and the glossary. They follow what the generated `CrudPage` sends (D05): `GET` returns
 * `{ items, nextCursor }`; `POST` creates; `PUT /:id` edits and is also how a row is switched off and on
 * (`active`), never `DELETE`. A generated form sends every field as a string, so a number, a switch or an
 * id may arrive as text and an empty text means "none". Every key is camelCase.
 */
/** The same real calendar date, for the settings contracts of other modules (the duty roster). */
export { day as calendarDay };
export { figuresDay } from './plant-settings-fields.js';

/** What every settings list returns. Switch-off lists never page: a plant's lists are short. */
export const settingsPage = <T extends z.ZodTypeAny>(row: T) =>
  z.object({ items: z.array(row), nextCursor: z.null() }).strict();

export const machineStatusSchema = z.enum(['active', 'idle', 'scrapped']);
export type MachineStatus = z.infer<typeof machineStatusSchema>;

const machineFields = {
  category: text,
  cell: text,
  area: text,
  location: text,
  segmentId: nullableId,
  groupId: nullableId,
  make: text,
  model: text,
  serial: text,
  year: num(z.number().int().min(1900).max(2100).nullable()),
  status: machineStatusSchema,
};

const amount = num(z.number().min(0).max(1_000_000).nullable());
const optionalDay = z.preprocess(blank, day.nullable());

/**
 * The register's nameplate columns (Bhaven's review rows 34 and 36): what the old platform's machine form holds and
 * its export prints. Optional in a reply, so a list made before them still reads.
 */
const nameplateFields = {
  controller: text,
  controllerModel: text,
  controllerSerial: text,
  purchasedOn: optionalDay,
  powerKw: amount,
  capacityKva: amount,
  assetCode: text,
};

/** Kept beside the columns in the machine's `metadata` (length and width in mm, conveyor side, efficiency %); set on create. */
const metadataFields = {
  lengthMm: amount,
  widthMm: amount,
  conveyor: text,
  efficiency: num(z.number().min(0).max(100).nullable()),
};
/** The `metadata` key each create field is stored under: the names the export and the machine page read. */
export const MACHINE_METADATA_KEYS = {
  lengthMm: 'length',
  widthMm: 'width',
  conveyor: 'conveyor',
  efficiency: 'efficiency',
} as const;

/**
 * The lock's rule that criticality starts at B for every machine. A new machine gets it from the create
 * schema; a machine stored before the rule (a null) is read as B, which is the legacy default.
 */
export const DEFAULT_MACHINE_CRITICALITY = 'B' as const;

/** A new machine. Criticality can be set here; afterwards it changes only through its own route. */
export const machineCreateSchema = dropBlanks(
  z
    .object({
      code,
      criticality: criticalitySchema.nullable(),
      ...machineFields,
      ...nameplateFields,
      ...metadataFields,
    })
    .partial()
    .required({ code: true })
    // Set after `.partial()`: a field-level default made optional by `.partial()` never runs, so a form
    // that leaves criticality empty would store a null instead of the lock's B.
    .extend({ criticality: criticalitySchema.nullable().default(DEFAULT_MACHINE_CRITICALITY) })
    .strict(),
);
export type MachineCreate = z.infer<typeof machineCreateSchema>;

/**
 * An edit. `effectiveFrom` dates a cell change (default today); it is read only when `cell` changes.
 * `criticality` may be sent back unchanged by a form but never changed here: `PUT /machines/:id/criticality`
 * also refreshes open tickets. `active: false` switches the machine off (`status: scrapped`).
 */
export const machinePatchSchema = z
  .object({
    code,
    criticality: z.preprocess(blank, criticalitySchema.nullable()),
    ...machineFields,
    ...nameplateFields,
    // Sent back unchanged by a form that echoes the whole row; changed only by their own routes
    // (`PUT /machines/:id/production-data`, `PUT /machines/:id/live-board`).
    excludedFromProduction: flag,
    hiddenFromBoard: flag,
    effectiveFrom: day,
    active: flag,
  })
  .partial()
  .strict();
export type MachinePatch = z.infer<typeof machinePatchSchema>;

const activeField = { active: z.boolean() };

/** `excludedFromProduction` rides on the row so the list can show the switch (ticket 77b); it is saved by its own route. */
export const machineReplySchema = z
  .object({
    id,
    code,
    ...machineFields,
    criticality: criticalitySchema.nullable(),
    excludedFromProduction: z.boolean(),
    // S85: hidden from the live board by its own switch (`PUT /machines/:id/live-board`).
    hiddenFromBoard: z.boolean().optional(),
    controller: z.string().nullable().optional(),
    controllerModel: z.string().nullable().optional(),
    controllerSerial: z.string().nullable().optional(),
    purchasedOn: z.string().nullable().optional(),
    powerKw: z.number().nullable().optional(),
    capacityKva: z.number().nullable().optional(),
    assetCode: z.string().nullable().optional(),
    ...activeField,
  })
  .strict();
export type MachineReply = z.infer<typeof machineReplySchema>;

/**
 * `PUT /machines/:id/production-data` (ticket 77a): the plant switches one machine to "not counted in production data"
 * (`true`) or back (`false`). Its breakdowns stay on record and keep counting in the manpower hours and the energy
 * list, and leave BD %, MTTR, MTBF, availability and the other production figures.
 */
export const machineProductionPatchSchema = z
  .object({
    excludedFromProduction: flag,
    // S85: why, when many machines are switched at once from the tree; kept on the audit line only.
    reason: z.string().trim().max(500).optional(),
  })
  .strict();
export type MachineProductionPatch = z.infer<typeof machineProductionPatchSchema>;

export const machineProductionReplySchema = z
  .object({ id, code, excludedFromProduction: z.boolean() })
  .strict();
export type MachineProductionReply = z.infer<typeof machineProductionReplySchema>;

/**
 * `PUT /machines/:id/live-board` (S85, ADR 0348): the plant hides one machine from the live board (`true`) or shows it
 * again (`false`). Its breakdowns still count everywhere else. `reason` is kept on the audit line only.
 */
export const machineBoardPatchSchema = z
  .object({ hiddenFromBoard: flag, reason: z.string().trim().max(500).optional() })
  .strict();
export type MachineBoardPatch = z.infer<typeof machineBoardPatchSchema>;

export const machineBoardReplySchema = z
  .object({ id, code, hiddenFromBoard: z.boolean() })
  .strict();
export type MachineBoardReply = z.infer<typeof machineBoardReplySchema>;

export const machineMoveReplySchema = z
  .object({
    id,
    machineId: id,
    fromCell: z.string().nullable(),
    toCell: z.string().nullable(),
    effectiveFrom: day,
  })
  .strict();
export type MachineMoveReply = z.infer<typeof machineMoveReplySchema>;

const segmentFields = {
  name,
  sort,
  showOnBoard: flag,
  groupBy: z.enum(['letters', 'category']),
};
export const segmentCreateSchema = dropBlanks(
  z
    .object({ code, ...segmentFields })
    .partial({ sort: true, showOnBoard: true, groupBy: true })
    .strict(),
);
/** `active: false` switches a segment off (refused while machines in it are in service). Hide it from the board only with `showOnBoard`. */
export const segmentPatchSchema = z
  .object({ code, ...segmentFields, active: flag })
  .partial()
  .strict();
export const segmentReplySchema = z
  .object({ id, code, ...segmentFields, showOnBoard: z.boolean(), ...activeField })
  .strict();
export type SegmentCreate = z.infer<typeof segmentCreateSchema>;
export type SegmentPatch = z.infer<typeof segmentPatchSchema>;
export type SegmentReply = z.infer<typeof segmentReplySchema>;

const groupFields = { name, sort, hidden: flag };
export const groupCreateSchema = dropBlanks(
  z
    .object({ segmentId: id, code, ...groupFields })
    .partial({ sort: true, hidden: true })
    .strict(),
);
/** `active` is "not hidden". A group never moves to another segment: its machines would no longer match. */
export const groupPatchSchema = z
  .object({ segmentId: id, code, ...groupFields, active: flag })
  .partial()
  .strict();
export const groupReplySchema = z
  .object({ id, segmentId: id, code, ...groupFields, hidden: z.boolean(), ...activeField })
  .strict();
export type GroupCreate = z.infer<typeof groupCreateSchema>;
export type GroupPatch = z.infer<typeof groupPatchSchema>;
export type GroupReply = z.infer<typeof groupReplySchema>;

const shiftTimes = { startsAt: clock, endsAt: clock };
/** `crossesMidnight` is worked out from the two times, never typed. A shift code is fixed once made: history names it. */
export const shiftCreateSchema = dropBlanks(z.object({ code, name, ...shiftTimes }).strict());
/** `active: false` switches a shift off: new reports and the board's config stop using it, history keeps it. */
export const shiftPatchSchema = z
  .object({ code, name, ...shiftTimes, active: flag })
  .partial()
  .strict();
export const shiftReplySchema = z
  .object({ id, code, name, ...shiftTimes, crossesMidnight: z.boolean(), ...activeField })
  .strict();
export type ShiftCreate = z.infer<typeof shiftCreateSchema>;
export type ShiftPatch = z.infer<typeof shiftPatchSchema>;
export type ShiftReply = z.infer<typeof shiftReplySchema>;

/**
 * A list entry's old codes (ticket 47): a generated form sends one comma-separated text (`'ele, hyd'`), an
 * array, or nothing, and every shape is stored and read back as a trimmed, lower-case array. The 0014 trigger
 * refuses a code or alias another entry of the same list claims, in any letter case.
 */
const aliases = z.preprocess(
  (value) => {
    const parts = typeof value === 'string' ? value.split(',') : value;
    if (!Array.isArray(parts)) return value;
    return parts
      .map((alias) => (typeof alias === 'string' ? alias.trim().toLowerCase() : alias))
      .filter((alias) => alias !== '');
  },
  z.array(z.string().min(1).max(40)),
);

/** A list's label may be a whole description (the failure codes' "NO DT" is 121 characters), not only a short name. */
const listLabel = z.string().trim().min(1).max(200);

const listFields = {
  label: listLabel,
  labelGu: text,
  labelHi: text,
  sort,
  isVendor: flag,
  pausesSla: flag,
  tag: z.string().trim().max(40).nullable(),
  /** Only on a work type or a breakdown category: a ticket carrying it needs the lockout steps confirmed before Start. */
  needsLockout: flag,
  /** The old codes folded onto this entry; edited on the failure-code list, a key of every list's reply. */
  aliases,
};
/** One entry of a list (wait reason, work type, quick problem ...). Its code is fixed once made: tickets keep it. */
export const listItemCreateSchema = dropBlanks(
  z
    .object({ code, ...listFields, active: flag })
    .partial()
    .required({ code: true, label: true })
    .strict(),
);
export const listItemPatchSchema = z
  .object({ code, ...listFields, active: flag })
  .partial()
  .strict();
export const listItemReplySchema = z
  .object({
    id,
    code,
    ...listFields,
    sort: z.number(),
    isVendor: z.boolean(),
    pausesSla: z.boolean(),
    needsLockout: z.boolean(),
    ...activeField,
  })
  .strict();
export type ListItemCreate = z.infer<typeof listItemCreateSchema>;
export type ListItemPatch = z.infer<typeof listItemPatchSchema>;
export type ListItemReply = z.infer<typeof listItemReplySchema>;

const glossaryFields = {
  source: z.string().trim().min(1).max(200),
  english: z.string().trim().min(1).max(200),
  direction: z.enum(['gu', 'gu-Latn', 'en']),
};
export const glossaryCreateSchema = dropBlanks(
  z.object(glossaryFields).partial({ direction: true }).strict(),
);
/** `active: false` switches a glossary term off. */
export const glossaryPatchSchema = z
  .object({ ...glossaryFields, active: flag })
  .partial()
  .strict();
export const glossaryReplySchema = z.object({ id, ...glossaryFields, ...activeField }).strict();
export type GlossaryCreate = z.infer<typeof glossaryCreateSchema>;
export type GlossaryPatch = z.infer<typeof glossaryPatchSchema>;
export type GlossaryReply = z.infer<typeof glossaryReplySchema>;

export * from './plant-registers.js';
