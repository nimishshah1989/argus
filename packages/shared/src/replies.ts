import {
  faultLearningReplySchema,
  plantRulesReplySchema,
  ruleDecisionSchema,
} from './fault-learning.js';
import { PLANNER_REPLY_SCHEMAS } from './planner.js';
import { PLANT_TASK_REPLY_SCHEMAS } from './plant-tasks.js';
import { z } from 'zod';
import { pmDraftReplySchema } from './pm-draft.js';
import { pmSignoffReplySchema } from './pm-signoff.js';
import {
  setupApplySchema,
  setupDocumentResultSchema,
  setupDocumentSchema,
  setupPreviewSchema,
  setupProgressSchema,
} from './setup.js';
import { setupSheetSavedSchema, setupSheetSchema } from './setup-sheet.js';
import { setupWorkbookProgressSchema, setupWorkbookResultSchema } from './setup-workbook.js';
import { diagnosisReplySchema } from './ai.js';
import {
  speechEnglishSchema,
  speechHeardSchema,
  speechLearnedSchema,
  speechStatusSchema,
} from './speech.js';
import {
  modelLookupReplySchema,
  photoReadingReplySchema,
  plateReadingReplySchema,
} from './machine-plate.js';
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
import { deskActionsReplySchema } from './desk-actions.js';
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
import { LIST_NAMES, listRowSchema, missingTranslationSchema, settingRowSchema } from './config.js';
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
  machineBoardReplySchema,
  machineReplySchema,
  segmentReplySchema,
  settingsPage,
  shiftReplySchema,
} from './plant-settings.js';
import { PM_TYPE_REPLIES, pmTypeReplySchema } from './pm-types.js';
import { SERVICE_REPLIES, serviceTypeReplySchema } from './services.js';
import { LEAVE_REPLIES } from './leave.js';
import { pmCalendarReplySchema, pmPlanReplySchema, pmRescheduleReplySchema } from './pm.js';
import { pmAnalysisReplySchema } from './pm-analysis.js';
import { pmFiguresReplySchema } from './pm-figures.js';
import { PM_OCCURRENCE_REPLIES } from './pm-occurrence.js';
import { PM_REQUEST_REPLIES } from './pm-requests.js';
import { PM_CHECK_REPLIES } from './pm-checks.js';
import { pmDayReplySchema } from './pm-day.js';
import { PM_SETUP_REPLIES } from './pm-setup.js';
import { pushKeyReplySchema, pushSentReplySchema } from './push.js';
import { SUPPORT_ACCESS_REPLIES } from './support-access.js';
import { ACCESS_REPLIES } from './access.js';
import { APPROVAL_REPLIES } from './approvals.js';
import { AUDIT_REPLIES } from './audit.js';
import { searchReplySchema } from './search.js';
import { CONVERSATION_REPLIES } from './conversation.js';
import { DASHBOARD_REPLIES } from './dashboards.js';
import { MANUAL_REPLIES } from './manuals.js';
import { CAPACITY_REPLIES } from './machine-specs.js';
import { EMERGENCY_REPLIES } from './emergency.js';
import { FEEDBACK_REPLIES } from './feedback.js';
import { FLOOR_REPLIES } from './floor-replies.js';
import { TRAVEL_REPLIES } from './travel.js';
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
import { machineFileReplySchema, machineFilesReplySchema } from './machine-files.js';
import {
  commandReplySchema,
  configReplySchema,
  configSameSchema,
  crewReplySchema,
  devicesReplySchema,
  failedJobsReplySchema,
  healthReplySchema,
  okReplySchema,
  recentCodesReplySchema,
  stateReplySchema,
  ticketDetailSchema,
  ticketPageSchema,
} from './reply-schemas.js';

export { errorBodySchema } from './error.js';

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
  ...PLANT_TASK_REPLY_SCHEMAS,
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
  ...APPROVAL_REPLIES,
  ...AUDIT_REPLIES,
  ...DASHBOARD_REPLIES,
  ...MANUAL_REPLIES,
  ...CAPACITY_REPLIES,
  ...EMERGENCY_REPLIES,
  ...FEEDBACK_REPLIES,
  ...FLOOR_REPLIES,
  ...TRAVEL_REPLIES,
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
  ...settingsResource('settings/pm-types', pmTypeReplySchema),
  ...PM_TYPE_REPLIES,
  [`GET ${P}/pm/calendar`]: pmCalendarReplySchema,
  [`POST ${P}/pm/reschedule`]: pmRescheduleReplySchema,
  ...PM_OCCURRENCE_REPLIES,
  ...PM_REQUEST_REPLIES,
  ...PM_CHECK_REPLIES,
  'GET /api/v1/pm/day': pmDayReplySchema,
  ...PM_SETUP_REPLIES,
  [`GET ${P}/pm/figures`]: pmFiguresReplySchema,
  [`GET ${P}/pm/analysis`]: pmAnalysisReplySchema,
  ...settingsResource('settings/registers', assetRegisterReplySchema),
  ...settingsResource('settings/service-types', serviceTypeReplySchema),
  ...SERVICE_REPLIES,
  ...LEAVE_REPLIES,
  ...settingsResource('roster', rosterReplySchema),
  [`POST ${P}/roster/copy`]: rosterCopyReplySchema,
  ...settingsResource('escalation-rules', ruleReplySchema),
  [`GET ${P}/analytics-profile`]: profilePageSchema,
  [`PUT ${P}/analytics-profile/:id`]: profileReplySchema,
  [`GET ${P}/analytics/figures`]: figuresReplySchema,
  [`POST ${P}/analytics/run`]: figuresReplySchema,
  [`GET ${P}/analytics/drill`]: drillReplySchema,
  [`GET ${P}/analytics/action-center`]: actionCenterBoardSchema,
  [`GET ${P}/desk/actions`]: deskActionsReplySchema,
  [`PUT ${P}/analytics/action-center/nudges/:key`]: actionCenterBoardSchema,
  [`DELETE ${P}/analytics/action-center/nudges/:key`]: actionCenterBoardSchema,
  [`POST ${P}/analytics/action-center/nudges/:key/ticket`]: nudgeTicketReplySchema,
  [`GET ${P}/analytics/team-focus/notes`]: focusNotesReplySchema,
  [`PUT ${P}/analytics/team-focus/notes`]: focusNotesReplySchema,
  [`GET ${P}/analytics/compare`]: compareReplySchema,
  [`GET ${P}/analytics/fix-search`]: fixSearchReplySchema,
  [`PUT ${P}/machines/:id/production-data`]: machineProductionReplySchema,
  [`PUT ${P}/machines/:id/live-board`]: machineBoardReplySchema,
  [`GET ${P}/machines/:id/moves`]: z.array(machineMoveReplySchema),
  [`PATCH ${P}/machines/:id/moves/:moveId`]: z.object({ move: machineMoveReplySchema }).strict(),
  ...commands,
  [`POST ${P}/tickets/past`]: commandReplySchema,
  [`GET ${P}/tickets`]: ticketPageSchema,
  [`GET ${P}/state`]: stateReplySchema,
  [`GET ${P}/state/crew`]: crewReplySchema,
  [`GET ${P}/tickets/recent-codes`]: recentCodesReplySchema,
  [`GET ${P}/fault-codes/rules`]: plantRulesReplySchema,
  [`GET ${P}/fault-codes/learning`]: faultLearningReplySchema,
  [`POST ${P}/fault-codes/rules`]: ruleDecisionSchema,
  [`GET ${P}/board/today`]: boardTodayReplySchema,
  [`GET ${P}/board/signoff`]: signoffFeedReplySchema,
  [`GET ${P}/tickets/:id/signoff-qr`]: null,
  [`GET ${P}/tickets/:id`]: ticketDetailSchema,
  [`GET ${P}/tickets/:id/why-why`]: whyWhyPayloadSchema.nullable(),
  [`PUT ${P}/tickets/:id/why-why`]: whyWhyPayloadSchema,
  [`PUT ${P}/tickets/:id/oem-cause`]: oemCausePayloadSchema,
  [`PUT ${P}/tickets/:id/pm-draft`]: pmDraftReplySchema,
  [`POST ${P}/tickets/:id/pm-signoff`]: pmSignoffReplySchema,
  [`PUT ${P}/tickets/:id/report`]: commandReplySchema,
  [`GET ${P}/tickets/:id/photos`]: ticketPhotosReplySchema,
  [`POST ${P}/tickets/:id/photos`]: ticketPhotoReplySchema,
  [`GET ${P}/tickets/:id/photos/:photoId`]: null,
  [`GET ${P}/tickets/:id/pdf`]: null,
  [`GET ${P}/tickets/:id/pm-pdf`]: null,
  [`GET ${P}/tickets/:id/diagnosis`]: diagnosisReplySchema,
  [`GET ${P}/speech`]: speechStatusSchema,
  [`PUT ${P}/speech/language`]: okReplySchema,
  [`POST ${P}/speech/notes`]: speechHeardSchema,
  [`POST ${P}/speech/approved`]: null,
  [`POST ${P}/speech/english`]: speechEnglishSchema,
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
  [`GET ${P}/setup/workbook`]: null,
  [`GET ${P}/setup/progress`]: setupWorkbookProgressSchema,
  [`POST ${P}/setup/workbook/check`]: setupWorkbookResultSchema,
  [`POST ${P}/setup/workbook/load`]: setupWorkbookResultSchema,
  [`POST ${P}/setup/workbook/checked-copy`]: null,
  [`GET ${P}/setup/sheet/:step`]: setupSheetSchema,
  [`PUT ${P}/setup/sheet/:step/rows`]: setupSheetSavedSchema,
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
  [`GET ${P}/machine-photos/reading`]: photoReadingReplySchema,
  [`POST ${P}/machines/:id/plate-reading`]: plateReadingReplySchema,
  [`GET ${P}/machines/:id/plate-reading/:fileId`]: plateReadingReplySchema,
  [`POST ${P}/machines/:id/model-lookup`]: modelLookupReplySchema,
  [`GET ${P}/machines/:id/model-lookup`]: modelLookupReplySchema,
};

export * from './reply-schemas.js';
