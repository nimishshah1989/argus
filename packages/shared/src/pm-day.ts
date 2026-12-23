import { z } from 'zod';
import { calendarDay } from './plant-settings.js';
import { PM_OCCURRENCE_STAGES, pmOccurrenceReplySchema } from './pm-occurrence.js';

/**
 * One day of the PM calendar as a page (ADR 0317, Bhaven's row PM32): every PM of the day with its people and its
 * standard time, and each maintenance person's working hours against it.
 */

const id = z.guid();
const minutes = z.number().int().min(0);

export const pmDayQuerySchema = z.object({ day: calendarDay }).strict();
export type PmDayQuery = z.infer<typeof pmDayQuerySchema>;

export const pmDayItemSchema = z
  .object({
    /** The date's id, else its job's, else its machine's: one row's own key. */
    key: id,
    /** Null for a plan's next due day that is no date yet, and for a PM job no date holds. */
    occurrenceId: id.nullable(),
    ticketId: id.nullable(),
    machineId: id,
    machineCode: z.string(),
    cell: z.string().nullable(),
    title: z.string(),
    /** The kind of PM; absent on the full PM. */
    typeName: z.string().optional(),
    /** The PM's standard time; null while nobody has set one. */
    standardMinutes: minutes.nullable(),
    stage: z.enum(PM_OCCURRENCE_STAGES).nullable(),
    /** The status of the date's job, once raised: until somebody starts it the PM is still scheduled. */
    jobStatus: z.string().optional(),
    toleranceDays: z.number().int().min(1),
    /** The plant day a done PM was closed: done on another day than this one, it takes none of this day's time. */
    doneOn: calendarDay.optional(),
    people: pmOccurrenceReplySchema.shape.assignments,
  })
  .strict();
export type PmDayItem = z.infer<typeof pmDayItemSchema>;

export const pmDayPersonSchema = z
  .object({
    personId: id,
    name: z.string(),
    onShift: z.boolean(),
    /** The person's working day; null when the plant has given no shift. */
    minutes: minutes.nullable(),
    /** The keys of the PMs the person is on. */
    pms: z.array(id),
    plannedMinutes: minutes,
    untimed: z.number().int().min(0),
    freeMinutes: minutes.nullable(),
    overMinutes: minutes,
  })
  .strict();
export type PmDayPersonReply = z.infer<typeof pmDayPersonSchema>;

export const pmDayReplySchema = z
  .object({
    day: calendarDay,
    today: calendarDay,
    /** False on a Sunday: production can name no PM for it. */
    workingDay: z.boolean(),
    /** Where the working hours come from: the roster's shifts that day, the plant's shift, or nowhere yet. */
    hoursFrom: z.enum(['roster', 'shift', 'none']),
    items: z.array(pmDayItemSchema),
    people: z.array(pmDayPersonSchema),
    team: z
      .object({
        onShift: z.number().int().min(0),
        onPm: z.number().int().min(0),
        plannedMinutes: minutes,
        freeMinutes: minutes.nullable(),
        unknown: z.number().int().min(0),
      })
      .strict(),
  })
  .strict();
export type PmDayReply = z.infer<typeof pmDayReplySchema>;
