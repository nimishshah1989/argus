import { z } from 'zod';

/**
 * Plant tasks (ADR 0450): work not tied to a machine (kaizen, tooling, cleaning, 5S, safety rounds). A task is an
 * ordinary work-request ticket raised through the `task` channel, so it has the ticket's start, pause, close, crew,
 * chat, photos, voice notes and history. A task may repeat the way a calendar event does; the repeat lives on a
 * `task_series` row and each day's task is raised as its own ticket. Tasks never feed the machine figures.
 */

/** The channel every plant task is raised through. Not a breakdown channel and not planned machine work. */
export const TASK_CHANNEL = 'task' as const;

export function isTaskChannel(channel: string | null | undefined): boolean {
  return channel === TASK_CHANNEL;
}

/** A real calendar day: 2027-02-30 is refused, not rolled over to March. */
const isCalendarDay = (d: string): boolean => {
  const at = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === d;
};
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'A day is written 2027-01-31')
  .refine(isCalendarDay, 'No such day');
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'A time is written 09:30');

/** How a repeat ends, as a calendar asks it: never, on a day, or after so many times. */
export const repeatEndSchema = z.union([
  z.object({ never: z.literal(true) }).strict(),
  z.object({ until: day }).strict(),
  z.object({ count: z.number().int().min(1).max(1000) }).strict(),
]);
export type RepeatEnd = z.infer<typeof repeatEndSchema>;

/** Monday is 1 and Sunday is 7 (ISO). */
export const weekdaySchema = z.number().int().min(1).max(7);

/** A month's day: a date (31 means the month's last day in a shorter month) or "2nd Tuesday" / "last Friday". */
export const monthOnSchema = z.union([
  z.object({ day: z.number().int().min(1).max(31) }).strict(),
  z
    .object({
      nth: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)]),
      weekday: weekdaySchema,
    })
    .strict(),
]);
export type MonthOn = z.infer<typeof monthOnSchema>;

const interval = z.number().int().min(1).max(365);
const except = z.array(day).max(500).optional();

/**
 * The calendar's Repeat box. "Every N days" is `day` with an interval; "Custom" is any of these with an interval.
 * `except` holds the days taken out of a series one at a time ("delete this one only").
 */
export const repeatSchema = z.discriminatedUnion('every', [
  z.object({ every: z.literal('none') }).strict(),
  z.object({ every: z.literal('day'), interval, ends: repeatEndSchema, except }).strict(),
  z
    .object({
      every: z.literal('week'),
      interval,
      days: z.array(weekdaySchema).min(1).max(7),
      ends: repeatEndSchema,
      except,
    })
    .strict(),
  z
    .object({
      every: z.literal('month'),
      interval,
      on: monthOnSchema,
      ends: repeatEndSchema,
      except,
    })
    .strict(),
]);
export type Repeat = z.infer<typeof repeatSchema>;
export type RepeatingRule = Exclude<Repeat, { every: 'none' }>;

/** One checklist point as the task asks it, and as the worker answers it. */
export const taskCheckSchema = z
  .object({
    id: z.string().min(1).max(40),
    label: z.string().trim().min(1).max(200),
    ok: z.boolean().nullable().optional(),
    note: z.string().max(500).optional(),
    /** Who answered the point and when: written by the server, never taken from a request. */
    by: z.string().uuid().nullable().optional(),
    at: z.string().max(40).nullable().optional(),
  })
  .strict();
export type TaskCheck = z.infer<typeof taskCheckSchema>;

/** What a task carries beyond an ordinary work request (`ticket.task_detail`, `task_series.detail`). */
export const taskDetailSchema = z
  .object({
    /** A code from the plant's own `task_category` list (kaizen, tooling, cleaning ...). */
    category: z.string().max(80).nullable(),
    checklist: z.array(taskCheckSchema).max(60),
    needsPhoto: z.boolean(),
    /** Someone signs it off after it is done (the shared approval steps, kind `task`). */
    needsCheck: z.boolean(),
    dueTime: clock.nullable(),
  })
  .strict();
export type TaskDetail = z.infer<typeof taskDetailSchema>;

const uuid = z.string().uuid();
const title = z.string().trim().min(2).max(200);
const place = z.string().trim().max(120).nullable();

/** POST /api/v1/plant-tasks: a one-off task (repeat `none`) or a repeating one. */
export const createPlantTaskSchema = z
  .object({
    title,
    location: place,
    detail: taskDetailSchema,
    assigneeId: uuid.nullable(),
    backupId: uuid.nullable(),
    startsOn: day,
    repeat: repeatSchema,
  })
  .strict();
export type CreatePlantTaskBody = z.infer<typeof createPlantTaskSchema>;

/** PUT /api/v1/plant-tasks/series/:id: change one day only, or that day and every one after it. */
export const editSeriesSchema = z
  .object({
    scope: z.enum(['one', 'future']),
    day,
    title: title.optional(),
    location: place.optional(),
    detail: taskDetailSchema.optional(),
    assigneeId: uuid.nullable().optional(),
    backupId: uuid.nullable().optional(),
    repeat: repeatSchema.optional(),
  })
  .strict();
export type EditSeriesBody = z.infer<typeof editSeriesSchema>;

/** DELETE-like stop: `one` takes that day out, `future` ends the series before that day. */
export const stopSeriesSchema = z.object({ scope: z.enum(['one', 'future']), day }).strict();
export type StopSeriesBody = z.infer<typeof stopSeriesSchema>;

/** PUT /api/v1/plant-tasks/:ticketId/checklist: the worker's answers so far. */
export const answerChecklistSchema = z
  .object({
    checks: z
      .array(
        z
          .object({
            id: z.string().min(1).max(40),
            ok: z.boolean().nullable(),
            note: z.string().max(500).optional(),
          })
          .strict(),
      )
      .max(60),
  })
  .strict();
export type AnswerChecklistBody = z.infer<typeof answerChecklistSchema>;

/** GET /api/v1/plant-tasks?from=&to=: each day's task, raised or still to come. */
export const plantTaskItemSchema = z
  .object({
    /** The ticket once the day's task is raised; null for a day still to come. */
    ticketId: uuid.nullable(),
    ref: z.string().nullable(),
    seriesId: uuid.nullable(),
    day,
    title: z.string(),
    location: z.string().nullable(),
    category: z.string().nullable(),
    assigneeId: uuid.nullable(),
    assigneeName: z.string().nullable(),
    status: z.enum(['upcoming', 'open', 'working', 'waiting', 'closed', 'cancelled']),
    /** Open past its day. */
    late: z.boolean(),
    checksDone: z.number().int(),
    checksTotal: z.number().int(),
    closedAt: z.string().nullable(),
    closedByName: z.string().nullable(),
    repeats: z.boolean(),
    /** The checklist with its answers once raised; the plan's points, unanswered, for a day to come. */
    checklist: z.array(taskCheckSchema),
    needsPhoto: z.boolean(),
    dueTime: z.string().nullable(),
  })
  .strict();
export type PlantTaskItem = z.infer<typeof plantTaskItemSchema>;

export const plantTasksReplySchema = z
  .object({ from: day, to: day, items: z.array(plantTaskItemSchema) })
  .strict();
export type PlantTasksReply = z.infer<typeof plantTasksReplySchema>;

export const plantTaskSeriesReplySchema = z
  .object({
    id: uuid,
    title: z.string(),
    location: z.string().nullable(),
    detail: taskDetailSchema,
    assigneeId: uuid.nullable(),
    backupId: uuid.nullable(),
    startsOn: day,
    repeat: repeatSchema,
    stoppedOn: day.nullable(),
  })
  .strict();
export type PlantTaskSeriesReply = z.infer<typeof plantTaskSeriesReplySchema>;

const createdSchema = z
  .object({ seriesId: uuid.nullable(), ticketId: uuid.nullable(), ref: z.string().nullable() })
  .strict();
const editedSchema = z.object({ seriesId: uuid, ticketId: uuid.nullable() }).strict();

/** The reply contracts of the plant task routes (spread into REPLY_SCHEMAS). */
export const PLANT_TASK_REPLY_SCHEMAS: Readonly<Record<string, z.ZodTypeAny>> = {
  'POST /api/v1/plant-tasks': createdSchema,
  'GET /api/v1/plant-tasks': plantTasksReplySchema,
  'GET /api/v1/plant-tasks/series/:id': plantTaskSeriesReplySchema,
  'PUT /api/v1/plant-tasks/series/:id': editedSchema,
  'POST /api/v1/plant-tasks/series/:id/stop': z.object({ seriesId: uuid }).strict(),
  'PUT /api/v1/plant-tasks/:id/checklist': taskDetailSchema,
};
