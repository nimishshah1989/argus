import { z } from 'zod';
import { calendarDay } from './plant-settings.js';
import { isoDateTimeSchema } from './ticket-reply.js';
import {
  PM_ASSIGNMENT_ROLES,
  PM_OCCURRENCE_SOURCES,
  PM_OCCURRENCE_STATES,
  type PmOccurrenceState,
} from './work-model.js';

/**
 * The contracts of the PM occurrence lifecycle (ADR 0095): a planned PM date walks from proposed to done with
 * production's agreement. The stored states are `PM_OCCURRENCE_STATES` (work-model.ts); this file holds what the
 * routes under `/api/v1/pm/occurrences` take and return, the `pm_notice_days` setting and the `pm.advance` job payload.
 */

const id = z.guid();

/** The `setting` key: how many days before a planned PM production is asked to confirm it. */
export const PM_NOTICE_DAYS_SETTING = 'pm_notice_days';
export const PM_NOTICE_DAYS_DEFAULT = 15;
export const pmNoticeDaysSchema = z.number().int().min(1).max(60);

/** The stored setting, or the default when it is missing or no longer valid. */
export function pmNoticeDaysOf(stored: unknown): number {
  const parsed = pmNoticeDaysSchema.safeParse(stored);
  return parsed.success ? parsed.data : PM_NOTICE_DAYS_DEFAULT;
}

/**
 * What a screen shows for a planned PM: the stored state, with `locked` split three ways. `assigned` is locked with
 * people on it and no job yet; `in_progress` is locked with its job raised and not closed.
 */
export const PM_OCCURRENCE_STAGES = [
  'proposed',
  'notified',
  'confirmed',
  'locked',
  'assigned',
  'in_progress',
  'done',
  'missed',
  'cancelled',
] as const satisfies readonly (PmOccurrenceState | 'assigned' | 'in_progress')[];
export type PmOccurrenceStage = (typeof PM_OCCURRENCE_STAGES)[number];

/** The moves a person makes through the API, as the route names them. */
export const PM_OCCURRENCE_COMMANDS = [
  'confirm',
  'propose-date',
  'move',
  'lock',
  'unlock',
  'start',
  'cancel',
] as const;
export type PmOccurrenceCommand = (typeof PM_OCCURRENCE_COMMANDS)[number];

/** Why, in the person's words. It is kept in the audit entry only; the tables have no note columns (ADR 0082). */
const reason = z.string().trim().min(1).max(500).optional();

/** `GET /pm/occurrences`: every filter is optional; `from` and `to` are plant days, both inclusive. */
export const pmOccurrenceQuerySchema = z
  .object({
    from: calendarDay.optional(),
    to: calendarDay.optional(),
    state: z.enum(PM_OCCURRENCE_STATES).optional(),
    machineId: id.optional(),
  })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: 'from must be on or before to',
    path: ['from'],
  });
export type PmOccurrenceQuery = z.infer<typeof pmOccurrenceQuerySchema>;

/** `POST /pm/occurrences`: maintenance adds one date by hand, on the machine's effective plan. */
export const pmOccurrenceCreateSchema = z
  .object({
    machineId: id,
    plannedOn: calendarDay,
    /** One of the machine's other PM types (ADR 0278); left out, the date is the full PM's. */
    typeId: id.optional(),
    reason,
  })
  .strict();
export type PmOccurrenceCreate = z.infer<typeof pmOccurrenceCreateSchema>;

/** The body of confirm, lock, unlock, start and cancel. */
export const pmOccurrenceActionSchema = z.object({ reason }).strict();
/** The body of propose-date and move: the new plant day. */
export const pmOccurrenceDateSchema = z.object({ plannedOn: calendarDay, reason }).strict();

/** A person id is kept in lower case, as the database spells it, so one person written two ways is one person. */
export const pmAssignmentSchema = z
  .object({
    personId: id.transform((value) => value.toLowerCase()),
    role: z.enum(PM_ASSIGNMENT_ROLES),
  })
  .strict();
export type PmAssignmentInput = z.infer<typeof pmAssignmentSchema>;

/** `PUT /pm/occurrences/:id/assignments`: the whole list, replacing what was there. A person appears once. */
export const pmAssignmentsPutSchema = z
  .object({ assignments: z.array(pmAssignmentSchema).max(20), reason })
  .strict()
  .refine(
    (body) => new Set(body.assignments.map((a) => a.personId)).size === body.assignments.length,
    {
      message: 'A person can be on a PM only once',
      path: ['assignments'],
    },
  );
export type PmAssignmentsPut = z.infer<typeof pmAssignmentsPutSchema>;

export const pmOccurrenceReplySchema = z
  .object({
    id,
    machineId: id,
    machineCode: z.string(),
    cell: z.string().nullable(),
    planId: id,
    planTitle: z.string(),
    /** How often the plan comes round, in days; null for a plan with no day interval. */
    intervalDays: z.number().int().positive().nullable(),
    /** The machine's last PM done: its newest done date, or the plan's own record when that is newer. */
    lastDoneOn: calendarDay.nullable(),
    plannedOn: calendarDay,
    /** How many days after `plannedOn` the PM can still be done before it counts as missed. */
    toleranceDays: z.number().int().min(1),
    source: z.enum(PM_OCCURRENCE_SOURCES),
    state: z.enum(PM_OCCURRENCE_STATES),
    stage: z.enum(PM_OCCURRENCE_STAGES),
    notifiedAt: isoDateTimeSchema.nullable(),
    confirmedAt: isoDateTimeSchema.nullable(),
    confirmedByPersonId: id.nullable(),
    lockedAt: isoDateTimeSchema.nullable(),
    doneOn: calendarDay.nullable(),
    /** ADR 0099: the day the plan's rule made it due, before it was placed (Bhavin's Target date). */
    targetOn: calendarDay.nullable().optional(),
    /** Done as part of moving the machine (Bhavin's Machine shift). */
    machineShift: z.boolean().optional(),
    /** Bhavin's Routine flag, as his sheet gives it. */
    routine: z.boolean().optional(),
    assignments: z.array(
      z
        .object({
          personId: id,
          name: z.string(),
          role: z.enum(PM_ASSIGNMENT_ROLES),
          /** ADR 0096: kept on a moved date but not free that day (another PM, or away on the roster). */
          notFree: z.literal(true).optional(),
        })
        .strict(),
    ),
    ticket: z.object({ id, ref: z.string(), status: z.string() }).strict().nullable(),
    /** On a done date: its filed report still misses a signature (ADR 0276 rule 5). Absent when all three signed. */
    signoffPending: z.literal(true).optional(),
    /** The PM type's name (ADR 0278); absent on the full PM. */
    typeName: z.string().optional(),
    /** How long this PM takes, in minutes; absent when nobody has said. */
    standardMinutes: z.number().int().positive().optional(),
    /** This PM type starts from its date: production is not asked to agree the day first (ADR 0278). */
    direct: z.literal(true).optional(),
  })
  .strict();
export type PmOccurrenceReply = z.infer<typeof pmOccurrenceReplySchema>;

export const pmOccurrenceListReplySchema = z
  .object({
    today: calendarDay,
    noticeDays: z.number().int(),
    items: z.array(pmOccurrenceReplySchema),
  })
  .strict();
export type PmOccurrenceListReply = z.infer<typeof pmOccurrenceListReplySchema>;

/** One line of a planned PM's history, from the audit trail: who moved it, from what to what, and why. */
export const pmOccurrenceHistorySchema = z
  .object({
    at: isoDateTimeSchema,
    action: z.string(),
    /** The login that acted; null when the daily job or a ticket close did. */
    loginId: id.nullable(),
    personId: id.nullable(),
    fromState: z.enum(PM_OCCURRENCE_STATES).nullable(),
    toState: z.enum(PM_OCCURRENCE_STATES).nullable(),
    fromDate: calendarDay.nullable(),
    toDate: calendarDay.nullable(),
    /** The job the move raised, took over, closed or gave back; null for a move that touched none. */
    ticketId: id.nullable(),
    /** A change of people: the list before and after. Null on every other entry. */
    assignmentsBefore: z.array(pmAssignmentSchema).nullable(),
    assignmentsAfter: z.array(pmAssignmentSchema).nullable(),
    /** The people a move to another day took off the date; empty when it took none. */
    unassignedPersonIds: z.array(id),
    reason: z.string().nullable(),
  })
  .strict();
export type PmOccurrenceHistory = z.infer<typeof pmOccurrenceHistorySchema>;

export const pmOccurrenceDetailReplySchema = pmOccurrenceReplySchema
  .extend({ history: z.array(pmOccurrenceHistorySchema) })
  .strict();
export type PmOccurrenceDetailReply = z.infer<typeof pmOccurrenceDetailReplySchema>;

/** Why a working day was not offered (ADR 0098); the first that applies is the one counted. */
export const PM_DAY_BLOCKS = [
  'machine_down',
  'machine_pm_near',
  'cell_busy',
  'day_full',
  'nobody_free',
] as const;
export type PmDayBlock = (typeof PM_DAY_BLOCKS)[number];

const count = z.number().int().min(0);

/** One offered day and the facts the screen needs to say why it was picked. */
export const pmSuggestionSchema = z
  .object({
    day: calendarDay,
    /** Days from the refused date; negative is earlier. */
    shiftDays: z.number().int(),
    earlier: z.boolean(),
    saturday: z.boolean(),
    /** Further from the refused date than the plan's tolerance. */
    outsideTolerance: z.boolean(),
    /** The plant's other planned PMs that day, and the maintenance people free that day. */
    plantPms: count,
    freePeople: count,
  })
  .strict();
export type PmSuggestionReply = z.infer<typeof pmSuggestionSchema>;

/**
 * `GET /pm/occurrences/:id/next-best`: up to three days to offer when production refuses the planned date, best
 * first. `wide` says the days inside the tolerance were all taken and three times the tolerance was searched. With
 * nothing free, `found` is false and `blockedBy` counts the working days by what took them.
 */
export const pmNextBestReplySchema = z
  .object({
    occurrenceId: id,
    refusedOn: calendarDay,
    today: calendarDay,
    toleranceDays: z.number().int().min(1),
    /** The plant's PMs per day. */
    cap: z.number().int().min(1),
    found: z.boolean(),
    wide: z.boolean(),
    suggestions: z.array(pmSuggestionSchema).max(3),
    reason: z.enum(['no_working_day', 'all_taken']).nullable(),
    blockedBy: z.object(Object.fromEntries(PM_DAY_BLOCKS.map((b) => [b, count]))).nullable(),
  })
  .strict();
export type PmNextBestReply = z.infer<typeof pmNextBestReplySchema>;

const P = '/api/v1/pm/occurrences';

/** The occurrence routes, spread into `REPLY_SCHEMAS`: every write answers with the occurrence as it now is. */
export const PM_OCCURRENCE_REPLIES = {
  [`GET ${P}`]: pmOccurrenceListReplySchema,
  [`GET ${P}/:id`]: pmOccurrenceDetailReplySchema,
  [`GET ${P}/:id/next-best`]: pmNextBestReplySchema,
  [`POST ${P}`]: pmOccurrenceReplySchema,
  ...Object.fromEntries(
    PM_OCCURRENCE_COMMANDS.map((command) => [`POST ${P}/:id/${command}`, pmOccurrenceReplySchema]),
  ),
  [`PUT ${P}/:id/assignments`]: pmOccurrenceReplySchema,
} as Record<string, z.ZodTypeAny>;

/** The `pm.advance` job payload: tenant-agnostic, so one daily schedule serves every plant. */
export const pmAdvancePayloadSchema = z.object({ v: z.literal(1) }).strict();
export type PmAdvancePayload = z.infer<typeof pmAdvancePayloadSchema>;
