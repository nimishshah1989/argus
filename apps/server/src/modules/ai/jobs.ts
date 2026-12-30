import type { PgBoss } from 'pg-boss';
import type { Pool } from 'pg';
import { logFailures, type JobRole } from '../../kernel/index.js';
import { createClaudeProvider } from './claude.js';
import { aiLookupConfigFromEnv, type AiConfig } from './config.js';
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
  /** The online lookup (ADR 0380). Default: Anthropic's API when `ANTHROPIC_API_KEY` is set, else none. */
  lookup?: { config: AiConfig; provider: AiProvider | null } | null;
}

/** The lookup's settings and provider from the environment; none without a key (never the fake: it would invent). */
function lookupFromEnv(): { config: AiConfig; provider: AiProvider } | null {
  const config = aiLookupConfigFromEnv(process.env);
  if (!config?.apiKey) return null;
  const provider = createClaudeProvider({
    apiKey: config.apiKey,
    model: config.model,
    maxOutputTokens: config.maxOutputTokens,
    timeoutMs: config.timeoutMs,
  });
  return { config, provider };
}

function lookupOf(deps: AiJobDeps) {
  const lookup = deps.lookup === undefined ? lookupFromEnv() : deps.lookup;
  return lookup ? { lookup } : {};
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
    ...lookupOf(deps),
  };
  await boss.work(
    AI_SUGGEST_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 2 },
    logFailures(AI_SUGGEST_QUEUE, async ([job]) => {
      if (job) await runSuggest(job.data, runtime);
    }),
  );
}
