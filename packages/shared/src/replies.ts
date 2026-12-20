import { PLANNER_REPLY_SCHEMAS } from './planner.js';
import { z } from 'zod';
import {
  setupApplySchema,
  setupDocumentResultSchema,
  setupDocumentSchema,
  setupPreviewSchema,
  setupProgressSchema,
} from './setup.js';
import { diagnosisReplySchema } from './ai.js';
import { speechHeardSchema, speechLearnedSchema, speechStatusSchema } from './speech.js';
import { auditPackSummarySchema } from './audit-pack.js';
import { insightsReplySchema, interventionReplySchema } from './insights-reply.js';
import {
  actionCenterBoardSchema,
  myActionsReplySchema,
  nudgeTicketReplySchema,
} from './action-center.js';
import { workFlowReplySchema } from './work-flow-reply.js';
import { responseRepairReplySchema } from './response-repair.js';
import {
  drillReplySchema,
  figuresReplySchema,
  profilePageSchema,
  profileReplySchema,
} from './analytics.js';
import { boardTodayReplySchema } from './board.js';
import { focusNotesReplySchema } from './team-focus-notes.js';
import { compareReplySchema } from './compare-pair.js';
import { fixSearchReplySchema } from './fix-search.js';
import { ticketPhotoReplySchema, ticketPhotosReplySchema } from './ticket-photos.js';
import { signoffFeedReplySchema } from './signoff.js';
import {
  actingChoicesReplySchema,
  brandReplySchema,
  loginReplySchema,
  meReplySchema,
} from './auth.js';
import {
  LIST_NAMES,
  listRowSchema,
  missingTranslationSchema,
  plantConfigSchema,
  settingRowSchema,
} from './config.js';
import {
  rosterCopyReplySchema,
  rosterReplySchema,
  ruleReplySchema,
} from './escalation-settings.js';
import { PEOPLE_REPLIES } from './people.js';
import {
  assetRegisterReplySchema,
  glossaryReplySchema,
  groupReplySchema,
  listItemReplySchema,
  logoReplySchema,
  machineMoveReplySchema,
  machineProductionReplySchema,
  machineReplySchema,
  segmentReplySchema,
  settingsPage,
  shiftReplySchema,
} from './plant-settings.js';
import {
  pmCalendarReplySchema,
  pmPlanForJobSchema,
  pmPlanReplySchema,
  pmRescheduleReplySchema,
} from './pm.js';
import { PM_OCCURRENCE_REPLIES } from './pm-occurrence.js';
import { pushKeyReplySchema, pushSentReplySchema } from './push.js';
import { lockoutSchema } from './lockout.js';
import { handbackSchema, slaPolicySchema, slaProjectionSchema } from './sla.js';
import { taskParentSchema, taskRowSchema, taskSummarySchema } from './tasks.js';
import { SUPPORT_ACCESS_REPLIES } from './support-access.js';
import { ACCESS_REPLIES } from './access.js';
import { AUDIT_REPLIES } from './audit.js';
import { searchReplySchema } from './search.js';
import { CONVERSATION_REPLIES } from './conversation.js';
import { DASHBOARD_REPLIES } from './dashboards.js';
import { MANUAL_REPLIES } from './manuals.js';
import { EMERGENCY_REPLIES } from './emergency.js';
import { COMMAND_ACTIONS } from './ticket.js';
import { whyWhyPayloadSchema } from './why-why.js';
import {
  consumptionFileReplySchema,
  consumptionReplySchema,
  criticalReplySchema,
  spareLineReplySchema,
  spareListReplySchema,
  spareQueueReplySchema,
  spareReplySchema,
  sparesAnalysisReplySchema,
  stockApplyReplySchema,
  stockPreviewReplySchema,
  stockUploadReplySchema,
  ticketSparesReplySchema,
} from './spares.js';
import { oemCausePayloadSchema } from './oem-cause.js';
import {
  escalationStateSchema,
  isoDateTimeSchema,
  storedReportSchema,
  ticketEventSchema,
  ticketIntervalSchema,
  ticketPersonSchema,
  ticketSchema,
} from './ticket-reply.js';
import { machineFileReplySchema, machineFilesReplySchema } from './machine-files.js';

export { errorBodySchema } from './error.js';

export const okReplySchema = z.object({ ok: z.literal(true) }).strict();
/** A failed background job as the admin's list shows it (ticket 78a). */
export const failedJobsReplySchema = z
  .object({
    items: z.array(
      z
        .object({
          id: z.string(),
          queue: z.string(),
          error: z.string(),
          attempts: z.number().int(),
          createdAt: isoDateTimeSchema,
          failedAt: isoDateTimeSchema.nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type FailedJobsReply = z.infer<typeof failedJobsReplySchema>;
export const devicesReplySchema = z
  .object({
    items: z.array(
      z
        .object({
          id: z.string().uuid(),
          device: z.string().nullable(),
          current: z.boolean(),
          lastSeenAt: isoDateTimeSchema,
          createdAt: isoDateTimeSchema,
        })
        .strict(),
    ),
  })
  .strict();
export const healthReplySchema = z.union([
  z
    .object({
      status: z.literal('ok'),
      /** The git commit this server was built from; null when the deploy did not say. */
      commit: z.string().nullable(),
      /** Migration ledger rows against migration files in the image; null when unknown. */
      migrations: z
        .object({
          applied: z.number().int().nullable(),
          expected: z.number().int().nullable(),
        })
        .strict(),
    })
    .strict(),
  z.object({ status: z.literal('down'), db: z.boolean(), queue: z.boolean() }).strict(),
]);
/**
 * A ticket as every reply carries it: tickets' fields, then accountability's `sla`, `handback` and `canAcknowledge`
 * parts. `canAcknowledge` is about the person using the session: true only when they may acknowledge this ticket now.
 */
export const ticketReplySchema = ticketSchema
  .extend({
    sla: slaProjectionSchema.nullable(),
    handback: handbackSchema.nullable(),
    canAcknowledge: z.boolean(),
    /** Optional so a client that builds a reply by hand may leave it out; the server always sends it. */
    escalation: escalationStateSchema.optional(),
    lockout: lockoutSchema.nullable().optional(),
  })
  .strict();
export const stateReplySchema = z
  .object({
    open: z.array(ticketReplySchema),
    needReport: z.array(ticketReplySchema),
    now: isoDateTimeSchema,
  })
  .strict();
export const ticketPageSchema = z
  .object({ items: z.array(ticketReplySchema), nextCursor: z.string().nullable() })
  .strict();
/** `task` is set only when a close left a follow-up task: the new ticket's id and reference. */
export const commandReplySchema = z
  .object({
    ticket: ticketReplySchema,
    task: z.object({ id: z.string(), ref: z.string() }).strict().optional(),
  })
  .strict();
export const ticketDetailSchema = z
  .object({
    ticket: ticketReplySchema,
    events: z.array(ticketEventSchema),
    people: z.array(ticketPersonSchema),
    /** Follow-up tasks left from this ticket, oldest reference first; cancelled ones are not listed. */
    tasks: z.array(taskRowSchema),
    taskSummary: taskSummarySchema,
    /** Set when this ticket is itself a follow-up task: the breakdown it was left from. */
    parent: taskParentSchema.nullable(),
    intervals: z.array(ticketIntervalSchema),
    report: storedReportSchema.nullable(),
    /** A PM job's effective plan and checklist (49c); null on every other ticket. */
    pmPlan: pmPlanForJobSchema.nullable(),
    /**
     * A breakdown's machine's average downtime per breakdown (the engine's MTTR in minutes) over the year before it was
     * reported; null when the ticket is not a breakdown on a machine or the machine has no breakdown to average.
     * Optional so a client that builds a reply by hand may leave it out; the server always sends it.
     */
    machineAverage: z
      .object({ downtimeMin: z.number(), breakdowns: z.number().int() })
      .strict()
      .nullable()
      .optional(),
  })
  .strict();
/** `/config`: plant's fields, then accountability's `slaPolicies` part, then the fingerprint. */
export const configReplySchema = plantConfigSchema
  .extend({ slaPolicies: z.array(slaPolicySchema.strict()), fp: z.string() })
  .strict();
export const configSameSchema = z.object({ same: z.literal(true), fp: z.string() }).strict();

/** `/state/crew`: who is on each working or paused ticket now, in which crew role, earliest joiner first. */
export const crewReplySchema = z
  .object({
    items: z.array(
      z
        .object({
          ticketId: z.string(),
          personId: z.string(),
          role: z.enum(['primary', 'support']),
          joinedAt: isoDateTimeSchema,
        })
        .strict(),
    ),
  })
  .strict();
export type Crew = z.infer<typeof crewReplySchema>;
/** `/tickets/recent-codes`: the codes this login wrote on its latest reports, newest first, at most 5 of each. */
export const recentCodesReplySchema = z
  .object({
    breakdownCategory: z.array(z.string()).max(5),
    failureComponent: z.array(z.string()).max(5),
  })
  .strict();
export type RecentCodes = z.infer<typeof recentCodesReplySchema>;

export type Ticket = z.infer<typeof ticketReplySchema>;
export type State = z.infer<typeof stateReplySchema>;
export type TicketPage = z.infer<typeof ticketPageSchema>;
export type CommandReply = z.infer<typeof commandReplySchema>;
export type TicketDetail = z.infer<typeof ticketDetailSchema>;
export type Config = z.infer<typeof configReplySchema>;

const P = '/api/v1';
const commands = Object.fromEntries(
  ['', ...COMMAND_ACTIONS.map((a) => `/${a}`)].map((a) => [
    `POST ${P}/tickets${a ? `/:id${a}` : ''}`,
    commandReplySchema,
  ]),
);
/** Settings screens (tickets 22, 23): list, create and `PUT /:id` (edit, switch off, switch on) share one row shape. */
const settingsResource = (path: string, schema: z.ZodTypeAny) => ({
  [`GET ${P}/${path}`]: settingsPage(schema),
  [`POST ${P}/${path}`]: schema,
  [`PUT ${P}/${path}/:id`]: schema,
});
const ok = (...keys: string[]) => Object.fromEntries(keys.map((k) => [k, okReplySchema]));

/** `METHOD /fastify/url` → schema of a non-error reply; `null` = binary success body. */
export const REPLY_SCHEMAS: Readonly<Record<string, z.ZodTypeAny | null>> = {
  ...PLANNER_REPLY_SCHEMAS,
  [`GET ${P}/health`]: healthReplySchema,
  [`GET ${P}/brand`]: brandReplySchema,
  [`GET ${P}/analytics/insights`]: insightsReplySchema,
  [`POST ${P}/analytics/interventions`]: interventionReplySchema,
  [`GET ${P}/analytics/work-flow`]: workFlowReplySchema,
  [`GET ${P}/analytics/response-repair`]: responseRepairReplySchema,
  [`GET ${P}/my/actions`]: myActionsReplySchema,
  [`PUT ${P}/my/actions/:key`]: myActionsReplySchema,
  [`POST ${P}/auth/login`]: loginReplySchema,
  [`GET ${P}/auth/me`]: meReplySchema,
  [`GET ${P}/auth/sessions`]: devicesReplySchema,
  [`GET ${P}/auth/acting`]: actingChoicesReplySchema,
  [`GET ${P}/jobs/failed`]: failedJobsReplySchema,
  [`GET ${P}/search`]: searchReplySchema,
  ...ok(
    `POST ${P}/auth/logout`,
    `POST ${P}/auth/password`,
    `POST ${P}/auth/acting`,
    `DELETE ${P}/auth/sessions/:id`,
    `POST ${P}/jobs/failed/:id/retry`,
    `PUT ${P}/settings/:key`,
    `PUT ${P}/settings/sla-policies`,
    `PUT ${P}/machines/:id/criticality`,
    `PUT ${P}/lists/:list/:code`,
    `DELETE ${P}/lists/:list/:id`,
    `PUT ${P}/translations/:id`,
    `POST ${P}/push/subscribe`,
    `POST ${P}/push/unsubscribe`,
  ),
  [`GET ${P}/config`]: z.union([configReplySchema, configSameSchema]),
  [`GET ${P}/settings`]: z.array(settingRowSchema),
  [`GET ${P}/lists/:list`]: z.array(listRowSchema),
  [`GET ${P}/translations/missing`]: z.array(missingTranslationSchema),
  [`GET ${P}/push/key`]: pushKeyReplySchema,
  [`POST ${P}/push/test`]: pushSentReplySchema,
  ...PEOPLE_REPLIES,
  ...SUPPORT_ACCESS_REPLIES,
  ...ACCESS_REPLIES,
  ...AUDIT_REPLIES,
  ...DASHBOARD_REPLIES,
  ...MANUAL_REPLIES,
  ...EMERGENCY_REPLIES,
  ...CONVERSATION_REPLIES,
  ...ok(`DELETE ${P}/dashboards/:id`),
  ...settingsResource('machines', machineReplySchema),
  ...settingsResource('segments', segmentReplySchema),
  ...settingsResource('groups', groupReplySchema),
  ...settingsResource('shifts', shiftReplySchema),
  ...LIST_NAMES.reduce(
    (all, list) => ({ ...all, ...settingsResource(`settings/lists/${list}`, listItemReplySchema) }),
    {},
  ),
  ...settingsResource('settings/glossary', glossaryReplySchema),
  ...settingsResource('settings/pm-plans', pmPlanReplySchema),
  [`GET ${P}/pm/calendar`]: pmCalendarReplySchema,
  [`POST ${P}/pm/reschedule`]: pmRescheduleReplySchema,
  ...PM_OCCURRENCE_REPLIES,
  ...settingsResource('settings/registers', assetRegisterReplySchema),
  ...settingsResource('roster', rosterReplySchema),
  [`POST ${P}/roster/copy`]: rosterCopyReplySchema,
  ...settingsResource('escalation-rules', ruleReplySchema),
  [`GET ${P}/analytics-profile`]: profilePageSchema,
  [`PUT ${P}/analytics-profile/:id`]: profileReplySchema,
  [`GET ${P}/analytics/figures`]: figuresReplySchema,
  [`POST ${P}/analytics/run`]: figuresReplySchema,
  [`GET ${P}/analytics/drill`]: drillReplySchema,
  [`GET ${P}/analytics/action-center`]: actionCenterBoardSchema,
  [`PUT ${P}/analytics/action-center/nudges/:key`]: actionCenterBoardSchema,
  [`DELETE ${P}/analytics/action-center/nudges/:key`]: actionCenterBoardSchema,
  [`POST ${P}/analytics/action-center/nudges/:key/ticket`]: nudgeTicketReplySchema,
  [`GET ${P}/analytics/team-focus/notes`]: focusNotesReplySchema,
  [`PUT ${P}/analytics/team-focus/notes`]: focusNotesReplySchema,
  [`GET ${P}/analytics/compare`]: compareReplySchema,
  [`GET ${P}/analytics/fix-search`]: fixSearchReplySchema,
  [`PUT ${P}/machines/:id/production-data`]: machineProductionReplySchema,
  [`GET ${P}/machines/:id/moves`]: z.array(machineMoveReplySchema),
  [`PATCH ${P}/machines/:id/moves/:moveId`]: z.object({ move: machineMoveReplySchema }).strict(),
  ...commands,
  [`POST ${P}/tickets/past`]: commandReplySchema,
  [`GET ${P}/tickets`]: ticketPageSchema,
  [`GET ${P}/state`]: stateReplySchema,
  [`GET ${P}/state/crew`]: crewReplySchema,
  [`GET ${P}/tickets/recent-codes`]: recentCodesReplySchema,
  [`GET ${P}/board/today`]: boardTodayReplySchema,
  [`GET ${P}/board/signoff`]: signoffFeedReplySchema,
  [`GET ${P}/tickets/:id/signoff-qr`]: null,
  [`GET ${P}/tickets/:id`]: ticketDetailSchema,
  [`GET ${P}/tickets/:id/why-why`]: whyWhyPayloadSchema.nullable(),
  [`PUT ${P}/tickets/:id/why-why`]: whyWhyPayloadSchema,
  [`PUT ${P}/tickets/:id/oem-cause`]: oemCausePayloadSchema,
  [`PUT ${P}/tickets/:id/report`]: commandReplySchema,
  [`GET ${P}/tickets/:id/photos`]: ticketPhotosReplySchema,
  [`POST ${P}/tickets/:id/photos`]: ticketPhotoReplySchema,
  [`GET ${P}/tickets/:id/photos/:photoId`]: null,
  [`GET ${P}/tickets/:id/pdf`]: null,
  [`GET ${P}/tickets/:id/diagnosis`]: diagnosisReplySchema,
  [`GET ${P}/speech`]: speechStatusSchema,
  [`PUT ${P}/speech/language`]: okReplySchema,
  [`POST ${P}/speech/notes`]: speechHeardSchema,
  [`POST ${P}/speech/approved`]: null,
  [`GET ${P}/speech/learned`]: speechLearnedSchema,
  [`GET ${P}/tickets/:id/why-why.pdf`]: null,
  [`GET ${P}/reports/day.pdf`]: null,
  [`GET ${P}/reports/monthly.pdf`]: null,
  [`GET ${P}/reports/annual.pdf`]: null,
  [`GET ${P}/reports/workbook.xlsx`]: null,
  [`GET ${P}/reports/audit-pack.pdf`]: null,
  [`GET ${P}/reports/audit-pack.xlsx`]: null,
  [`GET ${P}/reports/audit-pack/summary`]: auditPackSummarySchema,
  [`GET ${P}/setup`]: setupProgressSchema,
  [`GET ${P}/setup/templates/:step`]: null,
  [`POST ${P}/setup/:step/preview`]: setupPreviewSchema,
  [`POST ${P}/setup/batches/:id/apply`]: setupApplySchema,
  [`POST ${P}/setup/:step/document`]: setupDocumentSchema,
  [`GET ${P}/setup/documents/:id`]: setupDocumentResultSchema,
  [`GET ${P}/files/:id`]: null,
  [`GET ${P}/brand/logo`]: null,
  [`PUT ${P}/company/logo`]: logoReplySchema,
  [`GET ${P}/spares`]: spareListReplySchema,
  [`POST ${P}/spares`]: spareReplySchema,
  [`PATCH ${P}/spares/:id`]: spareReplySchema,
  [`GET ${P}/tickets/:id/spares`]: ticketSparesReplySchema,
  [`POST ${P}/tickets/:id/spares`]: spareLineReplySchema,
  [`POST ${P}/spare-lines/:id/void`]: spareLineReplySchema,
  [`POST ${P}/spares/stock/upload`]: stockUploadReplySchema,
  [`POST ${P}/spares/stock/batches/:id/check`]: stockPreviewReplySchema,
  [`POST ${P}/spares/stock/batches/:id/load`]: stockApplyReplySchema,
  [`GET ${P}/spares/consumption`]: consumptionReplySchema,
  [`POST ${P}/spares/consumption/file`]: consumptionFileReplySchema,
  [`GET ${P}/spares/consumption/file`]: null,
  [`GET ${P}/spares/queue`]: spareQueueReplySchema,
  [`POST ${P}/spares/queue/collect`]: z
    .object({ spellings: z.number(), known: z.number(), added: z.number() })
    .strict(),
  [`POST ${P}/spares/:id/merge`]: spareReplySchema,
  [`POST ${P}/spares/:id/accept`]: spareReplySchema,
  [`GET ${P}/spares/critical`]: criticalReplySchema,
  [`POST ${P}/spares/:id/critical`]: spareReplySchema,
  [`GET ${P}/spares/analysis`]: sparesAnalysisReplySchema,
  [`GET ${P}/machines/:id/files`]: machineFilesReplySchema,
  [`POST ${P}/machines/:id/files`]: machineFileReplySchema,
  [`GET ${P}/machines/:id/files/:fileId`]: null,
  [`POST ${P}/machines/:id/files/:fileId/remove`]: machineFileReplySchema,
};
