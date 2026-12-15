import { z } from 'zod';
import { calendarDay } from './plant-settings.js';
import {
  EMPLOYMENT_TYPES,
  POSITION_CATEGORIES,
  ROSTER_TEAMS,
  planSummarySchema,
  positionRequiredSchema,
  rosterRulesSchema,
  rosterShiftCodeSchema,
  rosterShiftsSchema,
  snapshotPlacementSchema,
} from './work-model.js';

/**
 * The manpower planner's requests and replies (ADR 0100), under `/api/v1/planner`. The board comes whole; every
 * figure on the screens (coverage, gaps, checks, the smart plan, a rotation preview) is computed from it with
 * `@uptimo/domain/roster`, the same functions the server guards a change with.
 */

const id = z.string().uuid();
const text = (max: number) => z.string().trim().min(1).max(max);
const day = calendarDay;
const hours = z.number().int().min(1).max(16).nullable();

/** What a person agreed to about two machines: no, on a standard shift only, or on a long shift too. */
export const TWO_MACHINES = ['no', 'short', 'long'] as const;

export const plannerPersonSchema = z
  .object({
    id,
    name: z.string(),
    title: z.string().nullable(),
    employeeCode: z.string().nullable(),
    employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
    cell: z.string().nullable(),
    machineGroup: z.string().nullable(),
    maxShiftHours: z.number().int().nullable(),
    twoMachines: z.enum(TWO_MACHINES).nullable(),
    worksSunday: z.boolean().nullable(),
    fixedShift: z.string().nullable(),
    rosterRole: z.string().nullable(),
    active: z.boolean(),
    team: z.enum(ROSTER_TEAMS),
  })
  .strict();
export type PlannerPerson = z.infer<typeof plannerPersonSchema>;

export const plannerMachineSchema = z
  .object({
    id,
    code: z.string(),
    category: z.string().nullable(),
    cell: z.string().nullable(),
    location: z.string().nullable(),
    needsPosition: z.boolean(),
  })
  .strict();
export type PlannerMachine = z.infer<typeof plannerMachineSchema>;

export const plannerPositionSchema = z
  .object({
    id,
    cell: z.string(),
    section: z.string().nullable(),
    label: z.string(),
    category: z.enum(POSITION_CATEGORIES),
    team: z.enum(ROSTER_TEAMS),
    machineId: id.nullable(),
    machineGroup: z.string().nullable(),
    required: positionRequiredSchema,
    active: z.boolean(),
    sort: z.number().int(),
  })
  .strict();
export type PlannerPosition = z.infer<typeof plannerPositionSchema>;

const planRef = z.object({ id, name: z.string() }).strict();

export const plannerBoardReplySchema = z
  .object({
    shifts: rosterShiftsSchema.or(z.array(z.never()).length(0)),
    rules: rosterRulesSchema,
    machines: z.array(plannerMachineSchema),
    positions: z.array(plannerPositionSchema),
    people: z.array(plannerPersonSchema),
    placements: z.array(snapshotPlacementSchema),
    fingerprint: z.string(),
    /** The approved plan the board still equals, or null once anything changed. */
    approval: planRef.extend({ by: z.string().nullable(), at: z.string() }).strict().nullable(),
    /** The locked plan that covers today, if any. */
    lockedPlan: planRef.extend({ validFrom: day, validTo: day }).strict().nullable(),
    may: z.object({ edit: z.boolean(), approve: z.boolean(), settings: z.boolean() }).strict(),
  })
  .strict();
export type PlannerBoardReply = z.infer<typeof plannerBoardReplySchema>;

const where = { positionId: id, shiftCode: rosterShiftCodeSchema, personId: id };

/** One edit of the board, as `RosterChange` in the domain. */
export const plannerChangeSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('place'), ...where, hours: hours.optional() }).strict(),
  z.object({ op: z.literal('remove'), ...where }).strict(),
  z.object({ op: z.literal('hours'), ...where, hours }).strict(),
  z
    .object({
      op: z.literal('replace'),
      placements: z.array(snapshotPlacementSchema).max(5000),
      cells: z.array(text(40)).max(100).optional(),
    })
    .strict(),
]);
export type PlannerChange = z.infer<typeof plannerChangeSchema>;

/** Why the edits were made, for the audit trail. */
export const PLANNER_CHANGE_REASONS = ['edit', 'smart_plan', 'rotation', 'undo'] as const;

export const plannerChangesSchema = z
  .object({
    changes: z.array(plannerChangeSchema).min(1).max(200),
    /** The fingerprint of the board the edits were made against; with it a stale edit is refused. */
    expect: z.string().max(40).optional(),
    reason: z.enum(PLANNER_CHANGE_REASONS).default('edit'),
  })
  .strict();

export const PLANNER_REFUSALS = [
  'unknown_position',
  'unknown_person',
  'unknown_shift',
  'position_off',
  'person_left',
  'already_there',
  'not_there',
  'double_booked',
  'board_changed',
] as const;

const refusal = z
  .object({
    problem: z.enum(PLANNER_REFUSALS),
    at: z.number().int(),
    personId: z.string().optional(),
    positionId: z.string().optional(),
    shiftCode: z.string().optional(),
  })
  .strict();

/** Applied, with the changes that undo it; or refused whole, with every reason. */
export const plannerChangesReplySchema = z.discriminatedUnion('applied', [
  z
    .object({
      applied: z.literal(true),
      fingerprint: z.string(),
      undo: z.object({ changes: z.array(plannerChangeSchema), expect: z.string() }).strict(),
      /** Placements of a loaded plan that were left out: the position is switched off or the person has left. */
      leftOut: z.number().int().min(0),
    })
    .strict(),
  z.object({ applied: z.literal(false), refusals: z.array(refusal) }).strict(),
]);
export type PlannerChangesReply = z.infer<typeof plannerChangesReplySchema>;

const positionFields = {
  cell: text(40),
  section: text(60).nullable(),
  label: text(120),
  category: z.enum(POSITION_CATEGORIES),
  team: z.enum(ROSTER_TEAMS),
  machineId: id.nullable(),
  machineGroup: text(80).nullable(),
  required: positionRequiredSchema,
  active: z.boolean(),
  sort: z.number().int().min(0).max(100000),
};
export const plannerPositionCreateSchema = z
  .object({
    ...positionFields,
    section: positionFields.section.default(null),
    machineId: positionFields.machineId.default(null),
    machineGroup: positionFields.machineGroup.default(null),
    category: positionFields.category.default('operator'),
    team: positionFields.team.default('production'),
    active: positionFields.active.default(true),
    sort: positionFields.sort.default(0),
  })
  .strict();
export const plannerPositionUpdateSchema = z.object(positionFields).partial().strict();

/** The planner's details of a person; the name, team and "has left" are edited on the People screen. */
export const plannerPersonUpdateSchema = z
  .object({
    employeeCode: text(40).nullable(),
    employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
    cell: text(40).nullable(),
    machineGroup: text(80).nullable(),
    maxShiftHours: z.number().int().min(1).max(16).nullable(),
    twoMachines: z.enum(TWO_MACHINES).nullable(),
    worksSunday: z.boolean().nullable(),
    fixedShift: rosterShiftCodeSchema.nullable(),
    rosterRole: text(60).nullable(),
  })
  .partial()
  .strict();
export type PlannerPersonUpdate = z.infer<typeof plannerPersonUpdateSchema>;

export const plannerSettingsSchema = z
  .object({ shifts: rosterShiftsSchema, rules: rosterRulesSchema })
  .partial()
  .strict();

export const plannerPlanSchema = z
  .object({
    id,
    name: z.string(),
    createdAt: z.string(),
    takenBy: z.string().nullable(),
    summary: planSummarySchema.nullable(),
    approvedBy: z.string().nullable(),
    approvedAt: z.string().nullable(),
    validFrom: day.nullable(),
    validTo: day.nullable(),
    lockedBy: z.string().nullable(),
    lockedAt: z.string().nullable(),
  })
  .strict();
export type PlannerPlan = z.infer<typeof plannerPlanSchema>;

export const plannerPlanDetailSchema = plannerPlanSchema
  .extend({ placements: z.array(snapshotPlacementSchema) })
  .strict();

/** Save the board as it stands; with `approve`, as the approved plan; with a period, as the plan for those days. */
export const plannerPlanCreateSchema = z
  .object({
    name: text(120),
    approve: z.boolean().default(false),
    validFrom: day.nullable().default(null),
    validTo: day.nullable().default(null),
  })
  .strict()
  .refine((p) => (p.validFrom === null) === (p.validTo === null), {
    message: 'Give both the first and the last day',
    path: ['validTo'],
  })
  .refine((p) => p.validFrom === null || p.validFrom <= p.validTo!, {
    message: 'The last day cannot be before the first',
    path: ['validTo'],
  });

const P = '/api/v1/planner';
const okReply = z.object({ ok: z.literal(true) }).strict();

/** `METHOD /fastify/url` → reply schema, spread into `REPLY_SCHEMAS`. */
export const PLANNER_REPLY_SCHEMAS: Readonly<Record<string, z.ZodTypeAny>> = {
  [`GET ${P}/board`]: plannerBoardReplySchema,
  [`POST ${P}/changes`]: plannerChangesReplySchema,
  [`POST ${P}/positions`]: plannerPositionSchema,
  [`PATCH ${P}/positions/:id`]: plannerPositionSchema,
  [`PATCH ${P}/people/:id`]: plannerPersonSchema,
  [`PUT ${P}/settings`]: okReply,
  [`GET ${P}/plans`]: z.array(plannerPlanSchema),
  [`POST ${P}/plans`]: plannerPlanSchema,
  [`GET ${P}/plans/:id`]: plannerPlanDetailSchema,
  [`DELETE ${P}/plans/:id`]: okReply,
  [`POST ${P}/plans/:id/load`]: plannerChangesReplySchema,
  [`POST ${P}/plans/:id/approve`]: plannerPlanSchema,
  [`POST ${P}/plans/:id/lock`]: plannerPlanSchema,
  [`POST ${P}/plans/:id/unlock`]: plannerPlanSchema,
};
