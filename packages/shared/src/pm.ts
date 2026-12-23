import { z } from 'zod';
import { blank, dropBlanks, flag, num } from './form.js';
import { calendarDay } from './plant-settings.js';
import { PM_OCCURRENCE_STAGES } from './pm-occurrence.js';

/**
 * The PM plan contracts (ticket 49, D17): one recurring plan per machine or category, with the checklist as a
 * numbered list on the row. Same `CrudPage` shape as the plant settings: `GET` returns `{ items, nextCursor }`,
 * `POST` creates, `PUT /:id` edits and is how a plan is switched off (`active`), never `DELETE`. A generated
 * form sends every field as text; an empty text means "none".
 */

const id = z.guid();
const text = z.string().trim().max(120).nullable();
const nullableId = z.preprocess(blank, id.nullable());
const title = z.string().trim().min(1).max(200);
const positiveDays = num(z.number().int().positive().max(3650));
const positiveNumber = num(z.number().positive().nullable());
const nonNegativeNumber = num(z.number().min(0).nullable());
const reading = num(z.number().nullable());
const nullableDay = z.preprocess(blank, calendarDay.nullable());

/**
 * The units a reading may be taken in (ADR 0097). The plant's PM report form measures geometry in millimetres
 * only; the rest are what a machine PM reads off a gauge or a meter, so a head can add such a point in Settings.
 */
export const PM_READING_UNITS = [
  'mm',
  'um',
  'deg',
  'bar',
  'kg/cm2',
  'degC',
  'A',
  'V',
  'rpm',
  '%',
] as const;
export type PmReadingUnit = (typeof PM_READING_UNITS)[number];

const itemId = z.string().min(1).max(200);
const point = z.number().int().positive();
/** The part of the plant's form a point sits in ("Mechanical", "Electrical / Electronics"); absent on older lists. */
const section = z.string().trim().min(1).max(60).optional();

/**
 * One point of a checklist (ADR 0097). A tick without a `label` is shown as "Point N" through i18n. `mandatory`
 * absent means no: a PM cannot be closed while a mandatory tick is undone or a mandatory reading is missing.
 * `min` and `max` are the limits of a reading, both ends allowed; a value outside them is out of limit.
 */
const tickItem = z
  .object({
    id: itemId,
    kind: z.literal('tick'),
    point,
    label: z.string().trim().min(1).max(200).optional(),
    mandatory: z.boolean().optional(),
    section,
  })
  .strict();
const readingItem = z
  .object({
    id: itemId,
    kind: z.literal('reading'),
    point,
    metric: z.string().min(1).max(20),
    label: z.string().min(1).max(120),
    unit: z.enum(PM_READING_UNITS),
    mandatory: z.boolean().optional(),
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
    section,
  })
  .strict();

export const pmChecklistItemSchema = z
  .discriminatedUnion('kind', [tickItem, readingItem])
  .superRefine((item, ctx) => {
    if (item.kind !== 'reading' || item.min === undefined || item.max === undefined) return;
    if (item.min > item.max)
      ctx.addIssue({
        code: 'custom',
        message: 'The lower limit cannot be above the upper limit',
        path: ['min'],
      });
  });
export type PmChecklistItem = z.infer<typeof pmChecklistItemSchema>;

/** The reading key of the machine's meter on a PM report; it is never a checklist item's id. */
export const PM_METER_READING = 'meter';
export const PM_CHECKLIST_MAX = 300;

/** A whole checklist as Settings writes it (ADR 0097): every id once, and none named like the meter's reading. */
export const pmChecklistSchema = z
  .array(pmChecklistItemSchema)
  .max(PM_CHECKLIST_MAX)
  .superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (item.id === PM_METER_READING || seen.has(item.id))
        ctx.addIssue({
          code: 'custom',
          message: 'Every point needs its own id',
          path: [index, 'id'],
        });
      seen.add(item.id);
    });
  });

/** The platform's measurement names are data (R5): the workbook stores the key, the phone shows the name. */
export const PM_MEASUREMENT_LABELS: Record<string, string> = {
  bx: 'Backlash X',
  by: 'Backlash Y',
  bz: 'Backlash Z',
  tx: 'Taper X',
  tz: 'Taper Z',
  txz: 'Taper XZ',
  tyz: 'Taper YZ',
  txy: 'Taper XY',
  sr: 'Spindle run out',
  tc: 'Tail stock centre',
  rb: 'Rotary B backlash',
  ra: 'Rotary A backlash',
  rr: 'Rotary run out',
  ra2: 'Rotary A run out',
  rb2: 'Rotary B run out',
  td: 'Tool disc',
  cr: 'Chuck run out',
};

const planFields = {
  title,
  machineId: nullableId,
  category: text,
  intervalDays: positiveDays,
  meterInterval: positiveNumber,
  meterTolerance: nonNegativeNumber,
  lastMeterReading: reading,
  lastDoneOn: nullableDay,
  checklist: pmChecklistSchema,
  /** How long the full PM of this machine takes (Bhaven's PM30). */
  standardMinutes: num(z.number().int().positive().max(10_080).nullable()),
};

/** A plan always has an interval: the meter is an additional trigger, never the only one (R6). */
export const pmPlanCreateSchema = dropBlanks(
  z
    .object({ ...planFields, active: flag })
    .partial()
    .required({ title: true, intervalDays: true })
    .strict(),
);
export const pmPlanPatchSchema = z
  .object({ ...planFields, active: flag })
  .partial()
  .strict();

export const pmPlanReplySchema = z
  .object({
    id,
    title,
    machineId: id.nullable(),
    category: text,
    intervalDays: z.number().int().nullable(),
    meterInterval: z.number().nullable(),
    meterTolerance: z.number().nullable(),
    lastMeterReading: z.number().nullable(),
    lastDoneOn: calendarDay.nullable(),
    checklist: z.array(pmChecklistItemSchema),
    /** How long this PM takes, in minutes; absent when nobody has said (ADR 0278). */
    standardMinutes: z.number().int().positive().optional(),
    active: z.boolean(),
    /** The plan's clock anchor, not its insertion time; an imported plan may start in the future (R2). */
    createdAt: z.string().datetime(),
  })
  .strict();
export type PmPlanReply = z.infer<typeof pmPlanReplySchema>;

/** What a ticket's detail carries for a PM job: the effective plan (R3) and its checklist. */
export const pmPlanForJobSchema = pmPlanReplySchema
  .omit({ createdAt: true })
  // The PM type's name, on a job of one (ADR 0278); absent on the full PM.
  .extend({ typeName: z.string().optional() })
  .strict();
export type PmPlanForJob = z.infer<typeof pmPlanForJobSchema>;

/** The `pm.generate` job payload (49b): tenant-agnostic, so one daily schedule serves every plant. */
export const pmGeneratePayloadSchema = z
  .object({ v: z.literal(1), horizonDays: z.number().int().min(0).max(3650).default(0) })
  .strict();
export type PmGeneratePayload = z.infer<typeof pmGeneratePayloadSchema>;

const DAY = 86_400_000;

/**
 * The part of a plan the next-due rule needs. `createdAt` is an ISO instant; the plan's clock anchor is its
 * plant-local day, never its UTC day (R2). 49a's settings screen, the calendar and the tests share this rule.
 */
export interface PmDueFields {
  createdAt: string;
  lastDoneOn: string | null;
  intervalDays: number | null;
}

/** The day of an instant in `timeZone`; `en-CA` prints the ISO calendar day, which sorts as text. */
export function plantDayOf(instant: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone ?? 'UTC' }).format(
    new Date(instant),
  );
}

/** The next due day: `last_done_on` else the plant-local anchor, plus the interval; null without one (R2). */
export function pmNextDue(plan: PmDueFields, timeZone?: string): string | null {
  if (!plan.intervalDays || plan.intervalDays <= 0) return null;
  const anchor = plan.lastDoneOn ?? plantDayOf(plan.createdAt, timeZone);
  return addDays(anchor, plan.intervalDays);
}

/**
 * The platform's move window (R4): 15 days when the interval is missing or long enough, otherwise
 * `max(1, min(15, round(15 × interval ÷ 182)))` — a 30-day plan is judged at ±2, a 182-day one at ±15.
 */
export function pmToleranceDays(intervalDays: number | null): number {
  if (intervalDays === null || intervalDays >= 150) return 15;
  return Math.max(1, Math.min(15, Math.round((15 * intervalDays) / 182)));
}

/** A calendar day plus `n` days: calendar arithmetic on the day string, no zone. */
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

/** A day inside the plan's tolerance window, both ends inclusive (R4). */
export function pmWithinWindow(day: string, dueOn: string, toleranceDays: number): boolean {
  return day >= addDays(dueOn, -toleranceDays) && day <= addDays(dueOn, toleranceDays);
}

/** `GET /api/v1/pm/calendar?from&to`: the grid's range, both ends inclusive plant days. */
export const pmCalendarQuerySchema = z
  .object({ from: calendarDay, to: calendarDay })
  .strict()
  .refine((range) => range.from <= range.to, {
    message: 'from must be on or before to',
    path: ['from'],
  });
export type PmCalendarQuery = z.infer<typeof pmCalendarQuerySchema>;

/**
 * One PM on the calendar (ADR 0148). A planned PM date (`pm_occurrence`) is the truth: it carries its `occurrenceId`
 * and its `stage`, and a move is the date's own move. Only a machine with no live date falls back to its effective
 * plan's next due, and an open PM job no date holds (history from before ADR 0095) still shows as itself; both have a
 * null `occurrenceId` and `stage`. `status` is `open` while a job is raised and not ended, else `planned`.
 */
export const pmCalendarItemSchema = z
  .object({
    occurrenceId: z.guid().nullable(),
    stage: z.enum(PM_OCCURRENCE_STAGES).nullable(),
    planId: z.guid().nullable(),
    machineId: z.guid(),
    machineCode: z.string().min(1).max(40),
    title: z.string().min(1).max(2000),
    dueOn: calendarDay,
    scheduledOn: calendarDay,
    toleranceDays: z.number().int().min(1).max(3650),
    ticketId: z.guid().nullable(),
    status: z.enum(['planned', 'open']),
    /** The status of a planned date's job, once raised: one nobody has started still reads as scheduled. */
    jobStatus: z.string().optional(),
    movable: z.boolean(),
    crowded: z.boolean(),
    suggestedOn: calendarDay.nullable(),
    /** On a PM job closed without a planned date: its report still misses a signature (ADR 0276 rule 5). */
    signoffPending: z.literal(true).optional(),
    /** The plan's frequency in days, on a plan's own next due (no stored date): the year plan fills the year with it. */
    intervalDays: z.number().int().positive().optional(),
    /** The PM type's name (ADR 0278); absent on the full PM. */
    typeName: z.string().optional(),
    /** On a round no date holds yet: production is not asked about this type, so it waits for nobody. */
    direct: z.literal(true).optional(),
  })
  .strict();
export type PmCalendarItem = z.infer<typeof pmCalendarItemSchema>;

export const pmCalendarReplySchema = z
  .object({
    from: calendarDay,
    to: calendarDay,
    today: calendarDay,
    cap: z.number().int().positive(),
    items: z.array(pmCalendarItemSchema),
    /** Checks per day and type (ADR 0278): how many machines have one. Absent when the plant has no such type. */
    checks: z
      .array(
        z
          .object({
            typeId: z.guid(),
            name: z.string(),
            day: calendarDay,
            machines: z.number().int().positive(),
            /** On a day behind or today: how many were ticked, and in how many a point was not OK. */
            done: z.number().int().nonnegative().optional(),
            notOk: z.number().int().nonnegative().optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();
export type PmCalendarReply = z.infer<typeof pmCalendarReplySchema>;

/** A drag or a "Move to" button: the occurrence (plan and/or open ticket) and the target plant day (R3). */
export const pmRescheduleSchema = z
  .object({
    machineId: z.guid(),
    planId: z.guid().nullable().optional(),
    ticketId: z.guid().nullable().optional(),
    scheduledOn: calendarDay,
  })
  .strict();
export type PmRescheduleBody = z.infer<typeof pmRescheduleSchema>;

export const pmRescheduleReplySchema = z
  .object({
    ticketId: z.guid(),
    ref: z.string().min(1).max(40),
    scheduledOn: calendarDay,
    /** True when the move materialised a new job, false when it moved an open ticket. */
    created: z.boolean(),
  })
  .strict();
export type PmRescheduleReply = z.infer<typeof pmRescheduleReplySchema>;
