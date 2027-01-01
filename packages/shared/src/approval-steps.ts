import { z } from 'zod';

/**
 * Who signs a request before it counts (ADR 0430): one ordered list of steps per kind of request, set per company in
 * Settings > Approvals. Leave requests and travel claims share this one setting, so both read and sign the same way.
 */

/** The `setting` row that holds every kind's steps. */
export const APPROVAL_STEPS_SETTING = 'approval_steps';

export const REQUEST_KINDS = ['leave', 'travel'] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

/** The roles that may be named on a step. Operators, shared boards and technicians sign nothing. */
export const APPROVER_ROLES = ['supervisor', 'head', 'plant_head', 'admin'] as const;
export type ApproverRole = (typeof APPROVER_ROLES)[number];

export const approvalStepSchema = z
  .object({
    /** Stable id of the step inside its list, kept on every sign-off. */
    key: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
    /** What the trail says, e.g. "Checked by". */
    label: z.string().trim().min(1).max(60),
    /** Any one person holding one of these roles may sign the step. */
    roles: z.array(z.enum(APPROVER_ROLES)).min(1).max(APPROVER_ROLES.length),
    /**
     * The step applies only when the request is bigger than this: days for leave, rupees for travel. Left out, the
     * step applies to every request.
     */
    over: z.number().min(0).max(1_000_000).optional(),
  })
  .strict();
export type ApprovalStep = z.infer<typeof approvalStepSchema>;

export const approvalStepsSchema = z
  .array(approvalStepSchema)
  .min(1)
  .max(5)
  .refine((steps) => new Set(steps.map((s) => s.key)).size === steps.length, {
    message: 'Each step needs its own key',
  });

/** The stored setting `approval_steps`: a kind left out runs on the default. */
export const approvalStepsSettingSchema = z
  .object({ leave: approvalStepsSchema.optional(), travel: approvalStepsSchema.optional() })
  .strict();
export type ApprovalStepsSetting = z.infer<typeof approvalStepsSettingSchema>;

/** A company that has set nothing: one step, signed by a head, the plant head or the admin. */
export const DEFAULT_APPROVAL_STEPS: readonly ApprovalStep[] = [
  { key: 'approve', label: 'Approved by', roles: ['head', 'plant_head', 'admin'] },
];

/**
 * One decision on a step, as stored on the request. It names the login, never the person: names are read when the
 * request is sent, so erasing a leaver leaves nothing to rewrite here.
 */
export const signoffSchema = z
  .object({
    step: z.string(),
    decision: z.enum(['approved', 'refused']),
    by_login: z.string(),
    at: z.string(),
    note: z.string().max(500).nullable(),
  })
  .strict();
export type Signoff = z.infer<typeof signoffSchema>;

/** A decision as a reply shows it: with the step's label and the signer's name. */
export const signoffViewSchema = z
  .object({
    step: z.string(),
    stepLabel: z.string(),
    decision: z.enum(['approved', 'refused']),
    byName: z.string(),
    at: z.string(),
    note: z.string().nullable(),
  })
  .strict();
export type SignoffView = z.infer<typeof signoffViewSchema>;
