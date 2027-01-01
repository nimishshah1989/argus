import type { Pool, PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { aiSuggestPayloadSchema, type AiOutcome, type AiSuggestPayload } from '@uptimo/shared';
import { jobDb, withTenant } from '../../kernel/index.js';
import { createRedactor, redactionTerms, type AiJson, type Redactor } from '../identity/index.js';
import type { AiConfig } from './config.js';
import { CONSENT_FREE, capReached, gateRealCalls } from './gates.js';
import { costMicroUsd, retryPlan } from './limits.js';
import {
  AiProviderError,
  type AiImage,
  type AiOutputSchema,
  type AiProvider,
  type AiUsage,
} from './provider.js';
import { claimSuggestion, markAttempt, settleSuggestion, type Settlement } from './repo.js';

export const AI_SUGGEST_QUEUE = 'ai.suggest';

export interface AiLoaded {
  task: string;
  input: AiJson;
  /** Evidence key sent to the model -> ticket id; only these may be cited (D22 section 4). */
  evidence?: Record<string, string>;
  /** Facts made by code and stored beside the answer; never sent. */
  facts?: AiJson;
  /** Pictures sent with the input (ADR 0380: a details plate only). They are not redacted: nothing else may be sent. */
  images?: AiImage[];
}
/** The pages a web search returned (empty without one): an answer may cite only these. */
export interface AiSearched {
  sources: string[];
}
export interface AiGrounded {
  output: AiJson;
  evidenceTicketIds: string[];
  dropped: number;
}

export interface AiFeature<T> {
  name: AiSuggestPayload['feature'];
  promptVersion: string;
  outputSchema: AiOutputSchema<T>;
  /** Room and time for one call, when the configured defaults (1,024 tokens, 30 s) are too small for the answer. */
  limits?: { maxOutputTokens: number; timeoutMs: number };
  /**
   * `lookup`: the input is public words only (a machine's make and model, ADR 0380), answered by the runtime's lookup
   * provider with web search. The plant's consent and the residency record are about plant data, so they do not gate
   * it; the monthly cap still does. `plate`: a details plate photo, read by the runtime's plate reader (ADR 0383).
   */
  route?: 'lookup' | 'plate' | 'manuals';
  /** With `route: 'lookup'`: the most searches one call may run. */
  webSearch?: { maxUses: number };
  /** Reads through published functions under the job's tenant; 'stale' when the subject is closed or gone. */
  load(
    tx: Pick<PoolClient, 'query'>,
    tenantId: string,
    subjectId: string,
  ): Promise<AiLoaded | 'stale'>;
  /** Transaction 3, before storing: check the answer against this call's evidence. Absent: stored as returned. */
  ground?(
    tx: Pick<PoolClient, 'query'>,
    tenantId: string,
    output: T,
    loaded: AiLoaded & AiSearched,
  ): Promise<AiGrounded>;
}
export type AiFeatures = Partial<Record<AiSuggestPayload['feature'], AiFeature<unknown>>>;

export interface AiLogLine {
  tenantId: string;
  module: 'ai';
  job: 'ai.suggest';
  feature: string;
  promptVersion: string;
  modelRef: string;
  suggestionId: string | null;
  attempt: number;
  inputTokens: number;
  outputTokens: number;
  costMicroUsd: number;
  outcome: AiOutcome;
  evidenceDropped: number;
  durationMs: number;
}

export interface AiRuntime {
  pool: Pool;
  boss: Pick<PgBoss, 'send'>;
  config: AiConfig;
  provider: AiProvider | null;
  features: AiFeatures;
  now: () => Date;
  log: (line: AiLogLine) => void;
  /** The online lookup's own settings and provider (ADR 0380); absent or null provider: lookups are off. */
  lookup?: { config: AiConfig; provider: AiProvider | null };
  /** The plate reader's own settings and provider (ADR 0383); absent or null provider: plates are off. */
  plate?: { config: AiConfig; provider: AiProvider | null };
  /** Manual answers' own provider (ADR 0166); absent: they use the main one. */
  manuals?: { config: AiConfig; provider: AiProvider | null };
}

type Prepared = {
  task: string;
  redacted: AiJson;
  redactor: Redactor;
  loaded: AiLoaded;
  maxOutputTokens?: number;
};
type Db = Pick<PoolClient, 'query'>;
type Claimed = { id: string; attempts: number };
/** What the log line learns on the way; the rest is fixed by the payload. */
type Progress = Pick<
  AiLogLine,
  'suggestionId' | 'attempt' | 'inputTokens' | 'outputTokens' | 'costMicroUsd' | 'evidenceDropped'
> & { modelRef?: string };

const NO_USAGE: AiUsage = { inputTokens: 0, outputTokens: 0 };

/** Transaction 1: gates, load, redact, cap. Reads only; the tenant comes only from the payload. */
async function prepare(
  payload: AiSuggestPayload,
  feature: AiFeature<unknown>,
  rt: AiRuntime,
): Promise<Prepared | AiOutcome> {
  const { tenantId } = payload;
  return withTenant(rt.pool, tenantId, async (tx) => {
    const gated =
      feature.route === 'lookup'
        ? null
        : await gateRealCalls(tx, tenantId, rt.config, feature.name);
    if (gated) return gated;
    const loaded = await feature.load(tx, tenantId, payload.subjectId);
    if (loaded === 'stale') return 'stale';
    const redactor = createRedactor(await redactionTerms(tx, tenantId));
    const redacted = redactor.redact(loaded.input);
    const prepared = {
      task: loaded.task,
      redacted,
      redactor,
      loaded,
      maxOutputTokens: feature.limits?.maxOutputTokens,
    };
    const over = await capReached(tx, tenantId, rt.config, {
      now: rt.now(),
      bytes: Buffer.byteLength(prepared.task + JSON.stringify(redacted)),
      maxOutputTokens: prepared.maxOutputTokens,
      images: loaded.images?.length ?? 0,
      searches: feature.webSearch?.maxUses ?? 0,
    });
    return over ? 'cap_reached' : prepared;
  });
}

function settlement(
  status: Settlement['status'],
  outcome: Settlement['outcome'],
  rt: AiRuntime,
  extra: { output?: AiJson; usage?: AiUsage; evidenceTicketIds?: string[] } = {},
): Settlement {
  const usage = extra.usage ?? NO_USAGE;
  return {
    status,
    outcome,
    output: extra.output ?? null,
    usage,
    costMicroUsd: costMicroUsd(usage, rt.config),
    evidenceTicketIds: extra.evidenceTicketIds ?? [],
    now: rt.now(),
  };
}

/** Transaction 2: claim, then the ceiling and the redaction scan, then count the try. */
async function claim(
  payload: AiSuggestPayload,
  prepared: Prepared,
  provider: AiProvider,
  rt: AiRuntime,
): Promise<{ claimed: Claimed } | { outcome: AiOutcome; id?: string }> {
  const { tenantId } = payload;
  return withTenant(rt.pool, tenantId, async (tx) => {
    const row = await claimSuggestion(tx, {
      tenantId,
      feature: payload.feature,
      subjectType: payload.subjectType,
      subjectId: payload.subjectId,
      ticketId: payload.subjectType === 'ticket' ? payload.subjectId : null,
      promptVersion: payload.promptVersion,
      modelRef: provider.modelRef,
      now: rt.now(),
    });
    if (!row) return { outcome: 'duplicate' as const };
    if (row.attempts >= 4) {
      await settleSuggestion(tx, tenantId, row.id, settlement('failed', 'provider_error', rt));
      return { outcome: 'provider_error' as const, id: row.id };
    }
    const text = prepared.task + '\n' + JSON.stringify(prepared.redacted);
    if (prepared.redactor.leaks(text)) {
      await settleSuggestion(tx, tenantId, row.id, settlement('failed', 'redaction_failed', rt));
      return { outcome: 'redaction_failed' as const, id: row.id };
    }
    const attempts = await markAttempt(tx, tenantId, row.id, rt.now());
    return { claimed: { id: row.id, attempts } };
  });
}

type SettledCall = { output: AiJson; usage: AiUsage; ground?: (tx: Db) => Promise<AiGrounded> };

/**
 * Grounding runs in a savepoint: if it throws, only its own statements are undone, so the paid call's tokens and
 * cost are still stored on a `failed` row and no second call is bought for an error a retry would repeat.
 */
async function groundIn(tx: Db, result: SettledCall): Promise<AiGrounded | null> {
  if (!result.ground) return { output: result.output, evidenceTicketIds: [], dropped: 0 };
  await tx.query('SAVEPOINT ai_ground');
  try {
    const grounded = await result.ground(tx);
    await tx.query('RELEASE SAVEPOINT ai_ground');
    return grounded;
  } catch (error) {
    await tx.query('ROLLBACK TO SAVEPOINT ai_ground');
    await tx.query('RELEASE SAVEPOINT ai_ground');
    const reason = (error as { code?: string; name?: string }).code ?? (error as Error).name;
    console.error(JSON.stringify({ event: 'ai.ground.failed', reason }));
    return null;
  }
}

/** Transaction 3: store the answer, or the failure and, when the table says so, the next try. */
async function settleCall(
  payload: AiSuggestPayload,
  claimed: Claimed,
  result: SettledCall | AiProviderError,
  rt: AiRuntime,
): Promise<AiOutcome> {
  const { tenantId } = payload;
  return withTenant(rt.pool, tenantId, async (tx) => {
    if (!(result instanceof AiProviderError)) {
      const grounded = await groundIn(tx, result);
      if (grounded === null) {
        await settleSuggestion(
          tx,
          tenantId,
          claimed.id,
          settlement('failed', 'schema_invalid', rt, { usage: result.usage }),
        );
        return 'schema_invalid';
      }
      await settleSuggestion(
        tx,
        tenantId,
        claimed.id,
        settlement('ready', 'ok', rt, {
          output: grounded.output,
          usage: result.usage,
          evidenceTicketIds: grounded.evidenceTicketIds,
        }),
      );
      return 'ok';
    }
    const step = retryPlan(result.code, claimed.attempts, result.retryAfterSeconds);
    const status = step.kind === 'retry' ? 'retry_wait' : 'failed';
    await settleSuggestion(
      tx,
      tenantId,
      claimed.id,
      settlement(status, result.code, rt, { usage: result.usage }),
    );
    if (step.kind === 'retry')
      await rt.boss.send(AI_SUGGEST_QUEUE, payload, {
        startAfter: step.afterSeconds,
        db: jobDb(tx as PoolClient),
      });
    return result.code;
  });
}

async function call(
  payload: AiSuggestPayload,
  feature: AiFeature<unknown>,
  prepared: Prepared,
  ctx: { rt: AiRuntime; provider: AiProvider; progress: Progress; claimed: Claimed },
): Promise<AiOutcome> {
  let result: Awaited<ReturnType<AiProvider['complete']>> | AiProviderError;
  try {
    result = await ctx.provider.complete({
      task: prepared.task,
      input: prepared.redacted,
      outputSchema: feature.outputSchema,
      ...feature.limits,
      ...(prepared.loaded.images ? { images: prepared.loaded.images } : {}),
      ...(feature.webSearch ? { webSearch: feature.webSearch } : {}),
    });
  } catch (error) {
    if (!(error instanceof AiProviderError)) throw error;
    result = error;
  }
  const usage = result.usage;
  Object.assign(ctx.progress, {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    costMicroUsd: costMicroUsd(usage, ctx.rt.config),
  });
  const settled: SettledCall | AiProviderError =
    result instanceof AiProviderError
      ? result
      : {
          output: result.output as AiJson,
          usage: result.usage,
          ground: feature.ground
            ? async (tx) => {
                const g = await feature.ground!(tx, payload.tenantId, result.output, {
                  ...prepared.loaded,
                  sources: result.sources ?? [],
                });
                ctx.progress.evidenceDropped = g.dropped;
                return g;
              }
            : undefined,
        };
  return settleCall(payload, ctx.claimed, settled, ctx.rt);
}

/** Manual answers run on their own provider when one is chosen (ADR 0166), else on the main one; both need the
 * record. A chosen provider without its key is off: the question never falls back to the main provider. */
function manualsRuntime(base: AiRuntime): AiRuntime | AiOutcome {
  if (base.manuals && !base.manuals.provider) return 'no_provider';
  const rt = base.manuals?.provider
    ? { ...base, config: base.manuals.config, provider: base.manuals.provider }
    : base;
  return rt.config.production && rt.config.residencyRecord === null ? 'no_residency' : rt;
}

/** The runtime a feature runs on: a lookup or a plate swaps in its own settings and provider (ADR 0380, 0383). */
function routed(feature: AiFeature<unknown>, base: AiRuntime): AiRuntime | AiOutcome {
  // ADR 0382 is the residency record for the consent-free features; every other one needs the filed record.
  const filed = base.config.residencyRecord !== null || CONSENT_FREE.includes(feature.name);
  if (feature.route === 'manuals') return manualsRuntime(base);
  if (!feature.route) return base.config.production && !filed ? 'no_residency' : base;
  const own = feature.route === 'lookup' ? base.lookup : base.plate;
  if (!own?.provider) return 'no_provider';
  return { ...base, config: own.config, provider: own.provider };
}

async function execute(
  payload: AiSuggestPayload,
  base: AiRuntime,
  progress: Progress,
): Promise<AiOutcome> {
  const feature = base.features[payload.feature];
  if (!feature || feature.promptVersion !== payload.promptVersion) return 'feature_off';
  const rt = routed(feature, base);
  if (typeof rt === 'string') return rt;
  const provider = rt.provider;
  if (!provider) return 'no_provider';
  // The log names the model that was actually asked (a manual answer may go to its own provider).
  progress.modelRef = provider.modelRef;
  const prepared = await prepare(payload, feature, rt);
  if (typeof prepared === 'string') return prepared;
  const claimed = await claim(payload, prepared, provider, rt);
  if (!('claimed' in claimed)) {
    progress.suggestionId = claimed.id ?? null;
    return claimed.outcome;
  }
  progress.suggestionId = claimed.claimed.id;
  progress.attempt = claimed.claimed.attempts;
  return call(payload, feature, prepared, { rt, provider, progress, claimed: claimed.claimed });
}

/** Parse, run every phase, and write exactly one log line for the outcome. */
export async function runSuggest(raw: unknown, rt: AiRuntime): Promise<AiOutcome> {
  const payload = aiSuggestPayloadSchema.parse(raw);
  const started = Date.now();
  const progress: Progress = {
    suggestionId: null,
    attempt: 0,
    inputTokens: 0,
    outputTokens: 0,
    costMicroUsd: 0,
    evidenceDropped: 0,
  };
  const outcome = await execute(payload, rt, progress);
  const { modelRef, ...counts } = progress;
  rt.log({
    tenantId: payload.tenantId,
    module: 'ai',
    job: 'ai.suggest',
    feature: payload.feature,
    promptVersion: payload.promptVersion,
    modelRef: modelRef ?? rt.provider?.modelRef ?? 'none',
    ...counts,
    outcome,
    durationMs: Date.now() - started,
  });
  return outcome;
}

export { gateRealCalls } from './gates.js';
