import { defineModule } from '../../kernel/index.js';
import { registerSafetyRoutes } from './routes.js';

export { EMERGENCY_ROUND_QUEUE } from './queue.js';
export { processRound, startSafetyJobs, type SafetyJobDeps } from './jobs.js';
export { firstRound, backupRound } from './chain.js';

/** The emergency button (ADR 0185): raise, answer, rounds until someone answers, close, the log and the chain. */
export const safetyModule = defineModule({ name: 'safety', register: registerSafetyRoutes });
