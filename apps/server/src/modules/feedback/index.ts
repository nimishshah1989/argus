import { defineModule } from '../../kernel/index.js';
import { registerFeedbackRoutes } from './routes.js';

export { feedbackConfigFromEnv, type FeedbackConfig } from './config.js';
export { FEEDBACK_SEND_QUEUE, startFeedbackJobs, type FeedbackJobDeps } from './jobs.js';
export { sendDueReports, type SendSummary } from './sender.js';
export { restoreReports, unsentReports, type CarriedReport } from './repo.js';

/** Reports from inside the app (ADR 0285): kept here first, then filed as issues in a private GitHub repository. */
export const feedbackModule = defineModule({ name: 'feedback', register: registerFeedbackRoutes });
