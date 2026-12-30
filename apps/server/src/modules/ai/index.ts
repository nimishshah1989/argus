import { contributeTicketListener, defineModule } from '../../kernel/index.js';
import { aiConfigFromEnv } from './config.js';
import { manualHintQueuer } from './manuals/queue.js';
import { registerMachinePhotoRoutes } from './machine-photos/routes.js';
import { registerManualRoutes } from './manuals/routes.js';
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
export { manualAnswerFeature, manualHintFeature } from './manuals/features.js';
export { machinePlateFeature, modelLookupFeature } from './machine-photos/features.js';
export { DOCUMENT_INGEST_QUEUE, startManualJobs } from './manuals/ingest.js';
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
    contributeTicketListener('manual_hint', manualHintQueuer(ai));
    registerManualRoutes(app, config, ai);
    registerMachinePhotoRoutes(app, config);
    const speech = speechConfigFromEnv(process.env);
    registerSpeechRoutes(app, {
      pool: config.pool,
      provider: pickSpeechProvider(speech),
      config: speech,
    });
  },
});
