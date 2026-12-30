export { withTenant } from '@uptimo/db';
export type { AuthContext } from './context.js';
export {
  addApprovalGate,
  approvalGatesOf,
  approvedReplayOf,
  REPLAY_HEADER,
  replayKey,
  type ApprovalGate,
  type GatedChange,
} from './approval-gates.js';
export {
  AUTH_MESSAGES,
  bearerToken,
  PUBLIC_ROUTES,
  isPublicRoute,
  registerAuthGuard,
  routeTable,
  type Authenticate,
  type PasswordChangeRequired,
  type RouteKey,
  type SupportCall,
} from './guard.js';
export { defineModule, type AppConfig, type ModuleDefinition } from './module.js';
export { PUBLIC_READ_PER_MINUTE, publicRouteCap } from './public-cap.js';
export { publicBaseDomainFromEnv } from './public-domain.js';
export {
  configParts,
  contributeConfigPart,
  contributeTicketListener,
  contributeTicketPart,
  ticketPartsAfterWrite,
  withTicketParts,
  type ConfigPart,
  type PartView,
  type TicketActor,
  type TicketPart,
  type TicketListener,
  type TicketWrite,
} from './reply-parts.js';
export { fieldProblem, idOrNotFound, refuse, type Refusal } from './contract.js';
export { NO_BODY, contract, type RouteContract } from './route-contract.js';
export { actingRefusal } from './acting.js';
export {
  isOnRoster,
  machineSwitchOffBlocker,
  setMachineSwitchOffCheck,
  setRosterLookup,
  type MachineSwitchOffCheck,
  type RosterLookup,
} from './guards.js';
export { registerReplyCheck, replyProblem } from './reply-check.js';
export { nulAt, registerTextGuard } from './text-guard.js';
export { registerHealth, releaseFromEnv, type Release } from './health.js';
export { bindLog, loggerOptions } from './logging.js';
export { createPool, type PoolErrorSink } from './db.js';
export { closeOnSignal, logFatalErrors, type ProcessLike } from './lifecycle.js';
export {
  REQUEST_DB_LIMITS,
  isDbLimitError,
  limitRequestPool,
  type RequestDbLimits,
} from './db-limits.js';
export { alarmLine, logFailures, type JobAlarm } from './job-log.js';
export { assertClockNearDatabase, jobDb, type JobRole, type JobsHandle } from './jobs.js';
export { rateLimitFromEnv } from './rate-limit-env.js';
export {
  PER_ADDRESS_CEILING_PER_MINUTE,
  PER_SESSION_PER_MINUTE,
  rateLimitKey,
  registerRateLimits,
} from './rate-limit.js';
export { badTextStatus, isBadTextInput } from './bad-input.js';
