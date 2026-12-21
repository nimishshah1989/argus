import { z } from 'zod';
import { calendarDay } from './plant-settings.js';
import { PM_OCCURRENCE_STAGES } from './pm-occurrence.js';
import { PM_OCCURRENCE_OPEN_STATES } from './work-model.js';

/**
 * The contract of `GET /api/v1/pm/figures?from&to` (ADR 0098): three figures read from the planned PM dates. The
 * period is by planned day, both ends inclusive; the overdue list is as of today whatever the period.
 */

const id = z.string().uuid();
const count = z.number().int().min(0);
const pct = z.number().min(0).max(100).nullable();
const DAY_MS = 86_400_000;

/** The longest period one read takes: a year and a day, so a leap year fits. */
export const PM_FIGURES_MAX_DAYS = 366;

export const pmFiguresQuerySchema = z
  .object({ from: calendarDay, to: calendarDay })
  .strict()
  .refine((q) => q.from <= q.to, { message: 'from must be on or before to', path: ['from'] })
  .refine((q) => (Date.parse(q.to) - Date.parse(q.from)) / DAY_MS < PM_FIGURES_MAX_DAYS, {
    message: 'The period can be a year at most',
    path: ['to'],
  });
export type PmFiguresQuery = z.infer<typeof pmFiguresQuerySchema>;

const machine = { machineId: id, machineCode: z.string(), cell: z.string().nullable() };

/**
 * PM on time: `onTime` out of the decided dates (on time, early, late, missed, past tolerance). `open` is still
 * inside its tolerance and `cancelled` was taken off the plan; neither is judged. `pct` is null with nothing decided.
 */
export const pmOnTimeSchema = z
  .object({
    onTime: count,
    early: count,
    late: count,
    missed: count,
    pastTolerance: count,
    open: count,
    cancelled: count,
    pct,
  })
  .strict();

/** An open date whose planned day has passed. */
export const pmOverdueRowSchema = z
  .object({
    id,
    ...machine,
    plannedOn: calendarDay,
    daysOverdue: z.number().int().min(1),
    toleranceDays: z.number().int().min(1),
    state: z.enum(PM_OCCURRENCE_OPEN_STATES),
    stage: z.enum(PM_OCCURRENCE_STAGES),
    /** Open after its tolerance: about to be missed, or late whatever happens. */
    pastTolerance: z.boolean(),
    /** Its job is already raised. */
    inProgress: z.boolean(),
  })
  .strict();

export const pmMissedRowSchema = z
  .object({ id, ...machine, plannedOn: calendarDay, toleranceDays: z.number().int().min(1) })
  .strict();

/** A done PM and the breakdowns reported on its machine inside the window after it. */
export const pmFollowedRowSchema = z
  .object({
    occurrenceId: id,
    ...machine,
    doneOn: calendarDay,
    /** False while the window after this PM is still running; such a PM is not in `judged` yet. */
    windowOver: z.boolean(),
    breakdowns: z.array(
      z
        .object({
          ticketId: id,
          ref: z.string(),
          reportedOn: calendarDay,
          days: z.number().int().min(1),
        })
        .strict(),
    ),
  })
  .strict();

export const pmBreakdownsAfterSchema = z
  .object({
    /** A breakdown counts from the day after the PM to this many days after it. */
    windowDays: z.number().int().min(1),
    done: count,
    /** The done PMs whose window is over, those of them that were followed, and their share. */
    judged: count,
    followed: count,
    sharePct: pct,
    /** Every breakdown that followed a done PM of the period, a ticket counted once. */
    breakdowns: count,
    machines: z.array(
      z.object({ ...machine, donePms: count, followedPms: count, breakdowns: count }).strict(),
    ),
    rows: z.array(pmFollowedRowSchema),
  })
  .strict();

export const pmFiguresReplySchema = z
  .object({
    from: calendarDay,
    to: calendarDay,
    today: calendarDay,
    onTime: pmOnTimeSchema,
    /** Every open date planned before today, oldest first, whatever the period. */
    overdue: z.array(pmOverdueRowSchema),
    /** The missed dates of the period, oldest first. */
    missed: z.array(pmMissedRowSchema),
    breakdownsAfter: pmBreakdownsAfterSchema,
  })
  .strict();
export type PmFiguresReply = z.infer<typeof pmFiguresReplySchema>;
