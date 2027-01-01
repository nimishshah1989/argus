import type { PgBoss } from 'pg-boss';
import type { Pool } from 'pg';
import { logFailures, type JobRole } from '../../kernel/index.js';
import { aiLookupConfigFromEnv, aiPlateConfigFromEnv, type AiConfig } from './config.js';
import { createConverseProvider } from './converse.js';
import { manualsAiFromEnv } from './manuals-ai.js';
import { diagnosisFeature } from './diagnosis.js';
import { pickProvider, type AiProvider } from './provider.js';
import { ensureAiQueue } from './queue.js';
import {
  AI_SUGGEST_QUEUE,
  runSuggest,
  type AiFeature,
  type AiFeatures,
  type AiLogLine,
} from './suggest.js';

export { AI_SUGGEST_QUEUE };

export interface AiJobDeps {
  pool: Pool;
  config: AiConfig;
  /** Default `pickProvider(config)`. */
  provider?: AiProvider | null;
  /** Default `{ diagnosis }`. */
  features?: AiFeatures;
  now?: () => Date;
  log?: (line: AiLogLine) => void;
  /** The online lookup (ADR 0383). Default: Nova with Web Grounding on the Bedrock key, else none. */
  lookup?: { config: AiConfig; provider: AiProvider | null } | null;
  /** The plate reader (ADR 0383). Default: a vision model on the Bedrock key in Mumbai, else none. */
  plate?: { config: AiConfig; provider: AiProvider | null } | null;
  /** Who writes manual answers (ADR 0166, AI_MANUALS_PROVIDER). Default from the environment; none: the main provider. */
  manuals?: { config: AiConfig; provider: AiProvider | null } | null;
}

type Own = { config: AiConfig; provider: AiProvider };

/** A Converse model's settings and provider; none without a Bedrock key (never the fake: it would invent). */
function converseOf(config: AiConfig | null): Own | null {
  if (!config?.apiKey) return null;
  const provider = createConverseProvider({
    apiKey: config.apiKey,
    region: config.bedrockRegion ?? 'ap-south-1',
    model: config.model,
    maxOutputTokens: config.maxOutputTokens,
    timeoutMs: config.timeoutMs,
    ...(config.signing ? { signing: config.signing } : {}),
  });
  return { config, provider };
}

function ownOf(deps: AiJobDeps) {
  const lookup =
    deps.lookup === undefined ? converseOf(aiLookupConfigFromEnv(process.env)) : deps.lookup;
  const plate =
    deps.plate === undefined ? converseOf(aiPlateConfigFromEnv(process.env)) : deps.plate;
  const manuals =
    deps.manuals === undefined ? manualsAiFromEnv(process.env, deps.config) : deps.manuals;
  return {
    ...(lookup ? { lookup } : {}),
    ...(plate ? { plate } : {}),
    ...(manuals ? { manuals } : {}),
  };
}

/**
 * Creates the queue for every role (senders need it) and, unless the role is `api` or no feature is registered
 * (a worker would only poll an empty queue every two seconds), the worker.
 */
export async function startAiJobs(boss: PgBoss, deps: AiJobDeps, role: JobRole): Promise<void> {
  await ensureAiQueue(boss);
  const features = deps.features ?? { diagnosis: diagnosisFeature as AiFeature<unknown> };
  if (role === 'api' || Object.keys(features).length === 0) return;
  const runtime = {
    pool: deps.pool,
    boss,
    config: deps.config,
    provider: deps.provider === undefined ? pickProvider(deps.config) : deps.provider,
    features,
    now: deps.now ?? (() => new Date()),
    log: deps.log ?? ((line: AiLogLine) => console.log(JSON.stringify(line))),
    ...ownOf(deps),
  };
  await boss.work(
    AI_SUGGEST_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 2 },
    logFailures(AI_SUGGEST_QUEUE, async ([job]) => {
      if (job) await runSuggest(job.data, runtime);
    }),
  );
}
