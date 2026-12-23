import { z } from 'zod';
import { calendarDay } from './plant-settings.js';
import { pmChecklistItemSchema } from './pm-checklist-item.js';
import { machinePmTypeOffReason, pmTypeReplySchema } from './pm-types.js';

/**
 * The PM setup of one kind of machine (ADR 0278, second addendum): its full PM and every other PM type together, and
 * for each machine which of them it has, why it is left out of one, and when each comes next.
 */

const id = z.guid();
const PATH = '/api/v1/pm/setup';

/** The full PM in the address of a save, where the other PMs give their type's id. */
export const PM_SETUP_FULL = 'full';
/** As many machines as one save may change: more than any one kind has at a plant. */
const MACHINES_MAX = 500;

export const pmSetupQuerySchema = z
  .object({ category: z.string().trim().min(1).max(120).optional() })
  .strict();

const machinePmSchema = z
  .object({
    /** Null for the full PM. */
    typeId: id.nullable(),
    /** False when this machine is left out of the type. */
    active: z.boolean(),
    offReason: z.string().nullable(),
    /** The machine's own frequency where it differs from the type's; null when it runs as the type says. */
    ownDays: z.number().int().positive().nullable(),
    /** The day it comes next; null for a check, for a PM with no frequency and for a machine left out. */
    nextOn: calendarDay.nullable(),
    /** The day is stored on the calendar; without it the day is worked out and nothing holds it yet. */
    planned: z.boolean(),
  })
  .strict();
export type PmSetupMachinePm = z.infer<typeof machinePmSchema>;

const setupMachineSchema = z
  .object({ id, code: z.string(), cell: z.string().nullable(), pms: z.array(machinePmSchema) })
  .strict();
export type PmSetupMachine = z.infer<typeof setupMachineSchema>;

export const pmSetupReplySchema = z
  .object({
    today: calendarDay,
    /** The kind this is the setup of; null while no machine has a category. */
    category: z.string().nullable(),
    kinds: z.array(z.object({ name: z.string(), machines: z.number().int() }).strict()),
    /** The kind's own full PM, which a machine without a plan of its own runs; null where the kind has none. */
    full: z
      .object({
        planId: id,
        intervalDays: z.number().int().positive().nullable(),
        standardMinutes: z.number().int().positive().nullable(),
        checklist: z.array(pmChecklistItemSchema),
      })
      .strict()
      .nullable(),
    types: z.array(pmTypeReplySchema),
    machines: z.array(setupMachineSchema),
    /** Whether this login may add and change the types themselves. */
    canEditTypes: z.boolean(),
  })
  .strict();
export type PmSetupReply = z.infer<typeof pmSetupReplySchema>;

/** `PUT /pm/setup/:typeId` ("full" for the full PM): which machines have this PM, and the day it comes next on each. */
export const pmSetupPutSchema = z
  .object({
    machines: z
      .array(
        z
          .object({
            machineId: id,
            /** Left out or taken in; absent leaves it as it is. */
            active: z.boolean().optional(),
            offReason: machinePmTypeOffReason.optional(),
            nextOn: calendarDay.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(MACHINES_MAX),
  })
  .strict();
export type PmSetupPut = z.infer<typeof pmSetupPutSchema>;

export const PM_SETUP_REPLIES: Record<string, z.ZodTypeAny> = {
  [`GET ${PATH}`]: pmSetupReplySchema,
  [`PUT ${PATH}/:typeId`]: z.object({ changed: z.number().int() }).strict(),
};
