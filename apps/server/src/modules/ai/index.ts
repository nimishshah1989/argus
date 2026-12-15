import { contributeTicketListener, defineModule } from '../../kernel/index.js';
import { aiConfigFromEnv } from './config.js';
import { diagnosisQueuer } from './queue.js';
import { registerAiRoutes } from './routes.js';
import { pickSpeechProvider, speechConfigFromEnv } from './speech/config.js';
import { registerSpeechRoutes } from './speech/routes.js';

export { aiConfigFromEnv, type AiConfig } from './config.js';
export {
  AiProviderError,
  createFakeProvider,
  pickProvider,
  type AiCompleteRequest,
  type AiCompleteResult,
  type AiJson,
  type AiOutputSchema,
  type AiProvider,
  type AiProviderErrorCode,
  type AiUsage,
  type FakeProvider,
  type FakeReply,
} from './provider.js';

export { AI_SUGGEST_QUEUE, startAiJobs, type AiJobDeps } from './jobs.js';
export { diagnosisFeature } from './diagnosis.js';
export { ensureAiQueue } from './queue.js';
export { latestSuggestion, type StoredSuggestion } from './repo.js';
export {
  gateRealCalls,
  type AiFeature,
  type AiFeatures,
  type AiGrounded,
  type AiLoaded,
} from './suggest.js';

export const aiModule = defineModule({
  name: 'ai',
  register: (app, config) => {
    const ai = aiConfigFromEnv(process.env);
    registerAiRoutes(app, config.pool, ai.production);
    contributeTicketListener('diagnosis', diagnosisQueuer(ai));
    const speech = speechConfigFromEnv(process.env);
    registerSpeechRoutes(app, {
      pool: config.pool,
      provider: pickSpeechProvider(speech),
      config: speech,
    });
  },
});
