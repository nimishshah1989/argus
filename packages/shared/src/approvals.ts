import { z } from 'zod';

/**
 * Approvals (S87, ADR 0348 point 4, ADR 0349): five changes a plant may make wait for a second person. All five are
 * off when a plant starts. A change that waits is saved as a `setting` row (`approval:<id>`), shows to its approvers in
 * the Action Center, and is made only when one of them approves it. Nobody approves their own change.
 */
export const APPROVAL_KINDS = [
  'closedBreakdown',
  'machineOut',
  'pmMove',
  'access',
  'replaceUpload',
] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

/** The built-in role that approves each kind (the wireframe's "Who approves"). */
export const APPROVER: Readonly<Record<ApprovalKind, 'plant_head' | 'head' | 'admin'>> = {
  closedBreakdown: 'plant_head',
  machineOut: 'plant_head',
  pmMove: 'head',
  access: 'admin',
  replaceUpload: 'admin',
};

/** After this many days without an answer, any admin may approve. */
export const APPROVAL_FALLBACK_DAYS = 2;
/** A PM moved by more than this many days waits (a skip always waits). */
export const PM_MOVE_FREE_DAYS = 7;

/**
 * The rights that count as "Settings or Analytics access": the Analytics and Settings switches of the People page
 * (`apps/web/src/screens/v2/settings-people/areas.ts`, whose test checks this list against them).
 */
export const GATED_ANALYTICS_CAPABILITIES: readonly string[] = [
  'analytics.view',
  'money.view',
  'planner.view',
  'planner.edit',
  'planner.approve',
  'tickets.diagnosis',
  'floor.view',
  'floor.manage',
];
export const GATED_SETTINGS_CAPABILITIES: readonly string[] = [
  'people.manage',
  'people.support_access',
  'people.access_map',
  'settings.lists',
  'settings.sla',
  'settings.failed_jobs',
  'setup.fill',
  'pm.plan',
  'planner.setup',
  'spares.manage',
  'manuals.manage',
  'audit.read',
  'audit.export',
  'ai.settings',
  'emergency.settings',
  'floor.settings',
  'conversation.manage',
  'travel.rates',
];
export const GATED_ACCESS_CAPABILITIES: readonly string[] = [
  ...GATED_ANALYTICS_CAPABILITIES,
  ...GATED_SETTINGS_CAPABILITIES,
];

/** Gated rights a change adds: in `after` and not in `before`. */
export function addedGatedRights(
  before: readonly string[],
  after: readonly string[],
): readonly string[] {
  const had = new Set(before);
  return after.filter((cap) => GATED_ACCESS_CAPABILITIES.includes(cap) && !had.has(cap));
}

export const APPROVAL_STATUSES = ['waiting', 'approved', 'refused', 'withdrawn'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

const who = z.object({ loginId: z.string(), name: z.string() }).strict();

/** One change that waits, or waited, for a second person. */
export const approvalChangeSchema = z
  .object({
    id: z.string(),
    kind: z.enum(APPROVAL_KINDS),
    /** What it is about, as the plant names it: a ticket ref, a machine code, a login, a file. */
    subject: z.string(),
    /** The change in a few words ("12 Jan to 25 Jan", "adds Analytics"). */
    detail: z.string(),
    status: z.enum(APPROVAL_STATUSES),
    madeBy: who,
    madeAt: z.string(),
    decidedBy: who.nullable(),
    decidedAt: z.string().nullable(),
    note: z.string().nullable(),
    /** The last time an approval was tried and the change itself was refused (the record moved on since). */
    problem: z.string().nullable(),
    /** What the reader may do with it now. */
    canApprove: z.boolean(),
    canWithdraw: z.boolean(),
  })
  .strict();
export type ApprovalChange = z.infer<typeof approvalChangeSchema>;

export const approvalsReplySchema = z
  .object({
    on: z.array(z.enum(APPROVAL_KINDS)),
    /** Whether the reader may switch them (the admin's right over the access map). */
    canSwitch: z.boolean(),
    /** The plant has fewer than two admins, so "access" cannot be turned on: nobody could approve. */
    oneAdmin: z.boolean(),
    changes: z.array(approvalChangeSchema),
  })
  .strict();
export type ApprovalsReply = z.infer<typeof approvalsReplySchema>;

export const approvalSwitchesSchema = z
  .object({ on: z.array(z.enum(APPROVAL_KINDS)).max(APPROVAL_KINDS.length) })
  .strict();
export type ApprovalSwitches = z.infer<typeof approvalSwitchesSchema>;

export const approvalDecisionSchema = z
  .object({ note: z.string().trim().max(300).optional() })
  .strict();
export type ApprovalDecision = z.infer<typeof approvalDecisionSchema>;

/** Reply schema of each approvals route, spread into `REPLY_SCHEMAS`. */
export const APPROVAL_REPLIES = {
  'GET /api/v1/approvals': approvalsReplySchema,
  'PUT /api/v1/approvals/switches': approvalsReplySchema,
  'POST /api/v1/approvals/:id/approve': approvalsReplySchema,
  'POST /api/v1/approvals/:id/refuse': approvalsReplySchema,
  'POST /api/v1/approvals/:id/withdraw': approvalsReplySchema,
} as const;
