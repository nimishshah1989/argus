import { z } from 'zod';
import { approvalStepsSchema, signoffViewSchema } from './approval-steps.js';

/**
 * Leave requests (ADR 0431): a person asks for days off, the company's approval steps sign it, and approved leave
 * tells the manpower plan, PM dates and job pickers that the person is away. Payroll is not kept here.
 */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const leaveTypeSchema = z
  .object({
    code: z.string().regex(/^[a-z][a-z0-9_]{0,23}$/),
    label: z.string().trim().min(1).max(40),
    /** Days allowed in one leave year; null is no limit kept. */
    daysPerYear: z.number().min(0).max(366).nullable(),
  })
  .strict();
export type LeaveType = z.infer<typeof leaveTypeSchema>;

/** The `setting` row that holds the leave types. */
export const LEAVE_SETTINGS_KEY = 'leave_types';

/** The stored setting `leave_types`. */
export const leaveSettingsSchema = z
  .object({
    types: z
      .array(leaveTypeSchema)
      .min(1)
      .max(12)
      .refine((t) => new Set(t.map((x) => x.code)).size === t.length, {
        message: 'Each leave type needs its own code',
      }),
    /** The month a leave year starts in: 1 = January, 4 = April. */
    yearStartsMonth: z.number().int().min(1).max(12),
  })
  .strict();
export type LeaveSettings = z.infer<typeof leaveSettingsSchema>;

/** A company that has set nothing yet: one plain type with no allowance, years from January. */
export const DEFAULT_LEAVE_SETTINGS: LeaveSettings = {
  types: [{ code: 'leave', label: 'Leave', daysPerYear: null }],
  yearStartsMonth: 1,
};

export const LEAVE_STATUSES = ['waiting', 'approved', 'refused', 'cancelled'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export const leaveRequestSchema = z
  .object({
    id: z.string(),
    personId: z.string(),
    personName: z.string(),
    typeCode: z.string(),
    typeLabel: z.string(),
    from: day,
    to: day,
    halfDay: z.boolean(),
    days: z.number(),
    /** The person's reason: sent only to the person, whoever filed it, and the people who may sign. */
    reason: z.string().nullable(),
    status: z.enum(LEAVE_STATUSES),
    signoffs: z.array(signoffViewSchema),
    /** The label of the step waiting now, when waiting. */
    waitingOn: z.string().nullable(),
    /** The viewer may sign the waiting step. */
    canSign: z.boolean(),
    /** The viewer may take the request back (their own, or one they filed, not started yet). */
    canCancel: z.boolean(),
    filedByName: z.string().nullable(),
    createdAt: z.string(),
  })
  .strict();
export type LeaveRequest = z.infer<typeof leaveRequestSchema>;

export const leaveBalanceSchema = z
  .object({
    typeCode: z.string(),
    label: z.string(),
    allowed: z.number().nullable(),
    taken: z.number(),
    waiting: z.number(),
    left: z.number().nullable(),
  })
  .strict();
export type LeaveBalance = z.infer<typeof leaveBalanceSchema>;

/** GET /api/v1/leave: my requests, the ones waiting for me, and my balance this leave year. */
export const leaveHomeReplySchema = z
  .object({
    /** Null when the login has no person (a shared phone): it can still sign nothing and file for nobody. */
    me: z.object({ personId: z.string(), name: z.string() }).strict().nullable(),
    year: z.object({ from: day, to: day }).strict(),
    balance: z.array(leaveBalanceSchema),
    mine: z.array(leaveRequestSchema),
    toSign: z.array(leaveRequestSchema),
    /** May file for other people (supervisors and up): workers without a login ask through them. */
    canFileForOthers: z.boolean(),
    /** The people a supervisor may file for (empty for everyone else). */
    people: z.array(z.object({ id: z.string(), name: z.string() }).strict()),
    types: z.array(leaveTypeSchema),
    /** The steps a leave request passes now, for the form's "who signs" line. */
    steps: approvalStepsSchema,
  })
  .strict();
export type LeaveHomeReply = z.infer<typeof leaveHomeReplySchema>;

export const leaveFileSchema = z
  .object({
    /** Left out: the login's own person. */
    personId: z.string().uuid().optional(),
    typeCode: z.string().min(1).max(24),
    from: day,
    to: day,
    halfDay: z.boolean().default(false),
    reason: z.string().trim().max(500).nullable().optional(),
  })
  .strict();
export type LeaveFile = z.input<typeof leaveFileSchema>;

export const leaveSignSchema = z
  .object({
    decision: z.enum(['approved', 'refused']),
    note: z.string().trim().max(500).nullable().optional(),
  })
  .strict();
export type LeaveSign = z.input<typeof leaveSignSchema>;

/** GET /api/v1/leave/team?from&to: who is away, for the planner and PM pickers (no reasons). */
export const leaveAwaySchema = z
  .object({
    personId: z.string(),
    personName: z.string(),
    from: day,
    to: day,
    halfDay: z.boolean(),
    typeLabel: z.string(),
    status: z.enum(['waiting', 'approved']),
  })
  .strict();
export type LeaveAway = z.infer<typeof leaveAwaySchema>;
export const leaveTeamReplySchema = z.object({ away: z.array(leaveAwaySchema) }).strict();
export type LeaveTeamReply = z.infer<typeof leaveTeamReplySchema>;

/** The reply of each leave route (ADR 0431), checked by the reply contract. */
export const LEAVE_REPLIES = {
  'GET /api/v1/leave': leaveHomeReplySchema,
  'POST /api/v1/leave': leaveRequestSchema,
  'POST /api/v1/leave/:id/sign': leaveRequestSchema,
  'POST /api/v1/leave/:id/cancel': leaveRequestSchema,
  'GET /api/v1/leave/team': leaveTeamReplySchema,
} as const;
