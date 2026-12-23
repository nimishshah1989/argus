import { z } from 'zod';
import { blank, dropBlanks, flag, num } from './form.js';
import { calendarDay } from './plant-settings.js';
import { pmChecklistItemSchema, pmChecklistSchema } from './pm.js';

/**
 * The types of PM a company runs beside the full PM (ADR 0278, Bhaven's PM30 and PM31). A type has a name, the machine
 * categories it is for (or the one machine it was made for), how often it comes round, how long it takes, who does it
 * and its own checklist. A machine takes the types of its category and may set its own frequency and time.
 */

const id = z.guid();

/** Who does a PM of this type: the maintenance team, as a job, or the operator at the machine, as a check. */
export const PM_DONE_BY = ['maintenance', 'operator'] as const;
export type PmDoneBy = (typeof PM_DONE_BY)[number];

/** The full PM is planned in weeks and months; a type that comes round sooner than this is a check, not a job. */
export const PM_JOB_MIN_DAYS = 7;

/**
 * A check is ticked on the spot: no planned date, no job, no production's agreement. That is a type the operator does,
 * and any type that comes round more than once a week (a job a day on every machine would bury the real ones).
 */
export const isPmCheck = (type: { doneBy: PmDoneBy; intervalDays: number | null }): boolean =>
  type.doneBy === 'operator' || (type.intervalDays ?? PM_JOB_MIN_DAYS) < PM_JOB_MIN_DAYS;

const name = z.string().trim().min(1).max(80);
/** Why a machine is left out of a PM type: asked each time, so next year's planner knows. */
export const machinePmTypeOffReason = z.string().trim().min(1).max(200);
const days = num(z.number().int().positive().max(3650));
/** One minute to a week of round-the-clock work. */
export const PM_MINUTES_MAX = 10_080;
const minutes = num(z.number().int().positive().max(PM_MINUTES_MAX).nullable());
const categories = z
  .array(z.string().trim().min(1).max(120))
  .max(50)
  .transform((list) => [...new Set(list)]);

const fields = {
  name,
  categories,
  machineId: z.preprocess(blank, id.nullable()),
  intervalDays: days,
  standardMinutes: minutes,
  doneBy: z.enum(PM_DONE_BY),
  askProduction: flag,
  /** A bigger PM done on the machine counts as this one too: its next day is counted from there. */
  coveredByBigger: flag,
  checklist: pmChecklistSchema,
};

export const pmTypeCreateSchema = dropBlanks(
  z
    .object({ ...fields, active: flag })
    .partial()
    .required({ name: true, intervalDays: true })
    .strict(),
);
export const pmTypePatchSchema = z
  .object({ ...fields, active: flag })
  .partial()
  .strict();

export const pmTypeReplySchema = z
  .object({
    id,
    name: z.string(),
    categories: z.array(z.string()),
    machineId: id.nullable(),
    intervalDays: z.number().int().positive(),
    standardMinutes: z.number().int().positive().nullable(),
    doneBy: z.enum(PM_DONE_BY),
    askProduction: z.boolean(),
    coveredByBigger: z.boolean(),
    checklist: z.array(pmChecklistItemSchema),
    active: z.boolean(),
  })
  .strict();
export type PmTypeReply = z.infer<typeof pmTypeReplySchema>;

/** One PM a machine has: the full PM first (`typeId` null), then its other types by name. */
export const machinePmTypeSchema = z
  .object({
    typeId: id.nullable(),
    /** The machine's own plan row; null for a full PM the machine takes from its category. */
    planId: id.nullable(),
    name: z.string(),
    /** What the machine runs on: its own figure, else its type's. */
    intervalDays: z.number().int().positive().nullable(),
    standardMinutes: z.number().int().positive().nullable(),
    /** The type's own figures, so the page can say which the machine changed; null on the full PM. */
    standard: z
      .object({
        intervalDays: z.number().int().positive(),
        standardMinutes: z.number().int().positive().nullable(),
      })
      .strict()
      .nullable(),
    doneBy: z.enum(PM_DONE_BY),
    askProduction: z.boolean(),
    coveredByBigger: z.boolean(),
    checklist: z.array(pmChecklistItemSchema),
    lastDoneOn: calendarDay.nullable(),
    /** The clock the next due day is counted from while the PM has not been done yet. */
    createdAt: z.string().datetime(),
    /** Switched off for this machine only. */
    active: z.boolean(),
    /** Why it was switched off here; null while it is on, and on one switched off before it was asked. */
    offReason: z.string().nullable(),
    /** Made for this machine alone, so all of it can be edited here. */
    onlyHere: z.boolean(),
  })
  .strict();
export type MachinePmType = z.infer<typeof machinePmTypeSchema>;

export const machinePmTypesReplySchema = z.object({ items: z.array(machinePmTypeSchema) }).strict();
export type MachinePmTypesReply = z.infer<typeof machinePmTypesReplySchema>;

/** `POST /machines/:id/pm-types`: a type for this machine alone. */
export const machinePmTypeCreateSchema = z
  .object({
    name,
    intervalDays: days,
    standardMinutes: minutes.optional(),
    doneBy: z.enum(PM_DONE_BY).optional(),
    askProduction: flag.optional(),
    coveredByBigger: flag.optional(),
    checklist: pmChecklistSchema.optional(),
  })
  .strict();
export type MachinePmTypeCreate = z.infer<typeof machinePmTypeCreateSchema>;

/**
 * `PUT /machines/:id/pm-types/:typeId`: what this machine does differently. An empty frequency or time goes back to the
 * type's own. The name, who does it and the checklist are the type's, so they change here only on a machine's own type.
 */
export const machinePmTypePatchSchema = z
  .object({
    intervalDays: num(z.number().int().positive().max(3650).nullable()),
    standardMinutes: minutes,
    active: flag,
    offReason: machinePmTypeOffReason,
    name,
    doneBy: z.enum(PM_DONE_BY),
    askProduction: flag,
    coveredByBigger: flag,
    checklist: pmChecklistSchema,
  })
  .partial()
  .strict();
export type MachinePmTypePatch = z.infer<typeof machinePmTypePatchSchema>;

const M = '/api/v1/machines/:id/pm-types';
export const PM_TYPE_REPLIES = {
  [`GET ${M}`]: machinePmTypesReplySchema,
  [`POST ${M}`]: machinePmTypesReplySchema,
  [`PUT ${M}/:typeId`]: machinePmTypesReplySchema,
} as Record<string, z.ZodTypeAny>;
