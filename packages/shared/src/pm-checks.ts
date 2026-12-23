import { z } from 'zod';
import { calendarDay } from './plant-settings.js';
import { PM_DONE_BY } from './pm-types.js';
import { PM_CHECKLIST_MAX } from './pm.js';

/** The checks ticked at the machine (ADR 0278): no planned date, no job, one tick a day per machine and PM type. */

const id = z.guid();

/** One point as it was answered; its words are kept with it, so a later change to the type rewrites nothing. */
export const pmCheckPointSchema = z
  .object({ id: z.string(), label: z.string(), ok: z.boolean() })
  .strict();
export type PmCheckPoint = z.infer<typeof pmCheckPointSchema>;

export const pmCheckItemSchema = z
  .object({
    machineId: id,
    machineCode: z.string(),
    cell: z.string().nullable(),
    typeId: id,
    name: z.string(),
    doneBy: z.enum(PM_DONE_BY),
    standardMinutes: z.number().int().positive().nullable(),
    /** The day it came due; before today when it was left undone. */
    dueOn: calendarDay,
    points: z.array(z.object({ id: z.string(), label: z.string() }).strict()),
    /** Today's tick: who, when, and the points that were not OK. Null while it is still to do. */
    done: z
      .object({ by: z.string(), at: z.string().datetime(), notOk: z.array(z.string()) })
      .strict()
      .nullable(),
  })
  .strict();
export type PmCheckItem = z.infer<typeof pmCheckItemSchema>;

/** `GET /pm/checks`: today's checks this login may tick, the ones to do first, then those done today. */
export const pmChecksReplySchema = z
  .object({
    today: calendarDay,
    /** The login's own cell, which the list keeps to; null shows every cell. */
    cell: z.string().nullable(),
    items: z.array(pmCheckItemSchema),
  })
  .strict();
export type PmChecksReply = z.infer<typeof pmChecksReplySchema>;

/** `POST /pm/checks`: the check is done now, and these points were not OK; every other point was. */
export const pmCheckTickSchema = z
  .object({
    machineId: id,
    typeId: id,
    notOk: z.array(z.string().max(200)).max(PM_CHECKLIST_MAX).default([]),
  })
  .strict();
export type PmCheckTick = z.input<typeof pmCheckTickSchema>;

export const PM_CHECK_REPLIES: Record<string, z.ZodTypeAny> = {
  'GET /api/v1/pm/checks': pmChecksReplySchema,
  'POST /api/v1/pm/checks': pmCheckItemSchema,
};
