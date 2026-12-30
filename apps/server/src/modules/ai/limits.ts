import type { AiConfig } from './config.js';
import type { AiProviderErrorCode, AiUsage } from './provider.js';

export type RetryStep = { kind: 'retry'; afterSeconds: number } | { kind: 'fail' };

const FAIL: RetryStep = { kind: 'fail' };
const PROVIDER_ERROR_WAITS = [30, 120];
const BACKOFF_WAITS = [60, 120, 240];
const MAX_RETRY_AFTER_SECONDS = 600;

/**
 * `attempts` is the row's total provider calls, this one included. The limit counts all attempts
 * on the row, whatever earlier ones returned, so no row ever exceeds four calls.
 */
export function retryPlan(
  code: AiProviderErrorCode | 'redaction_failed',
  attempts: number,
  retryAfterSeconds: number | null,
): RetryStep {
  switch (code) {
    case 'provider_error': {
      const wait = PROVIDER_ERROR_WAITS[attempts - 1];
      return attempts < 3 && wait !== undefined ? { kind: 'retry', afterSeconds: wait } : FAIL;
    }
    case 'rate_limited':
    case 'overloaded': {
      const wait =
        retryAfterSeconds !== null
          ? Math.min(retryAfterSeconds, MAX_RETRY_AFTER_SECONDS)
          : BACKOFF_WAITS[attempts - 1];
      return attempts < 4 && wait !== undefined ? { kind: 'retry', afterSeconds: wait } : FAIL;
    }
    case 'schema_invalid':
      return attempts < 2 ? { kind: 'retry', afterSeconds: 30 } : FAIL;
    default:
      return FAIL;
  }
}

/** Anthropic's web search list price: 10 USD per 1,000 searches, so 10,000 micro-USD a search. */
export const WEB_SEARCH_MICRO_USD = 10_000;

/** 1 USD per million tokens is 1 micro-USD per token; each web search adds its own price. */
export function costMicroUsd(usage: AiUsage, config: AiConfig): number {
  return Math.ceil(
    usage.inputTokens * config.priceInputUsdPerMtok +
      usage.outputTokens * config.priceOutputUsdPerMtok +
      (usage.webSearches ?? 0) * (config.searchMicroUsd ?? WEB_SEARCH_MICRO_USD),
  );
}

/**
 * A token is at least one byte, so the byte length bounds the text's input tokens from above. Pictures and the pages a
 * search reads are not in the prompt's bytes, so a call that has them passes their worst case as `extra`.
 */
export function maxCallCostMicroUsd(
  promptBytes: number,
  config: AiConfig,
  maxOutputTokens = config.maxOutputTokens,
  extra: { inputTokens: number; searches: number } = { inputTokens: 0, searches: 0 },
): number {
  return Math.ceil(
    (promptBytes + extra.inputTokens) * config.priceInputUsdPerMtok +
      maxOutputTokens * config.priceOutputUsdPerMtok +
      extra.searches * (config.searchMicroUsd ?? WEB_SEARCH_MICRO_USD),
  );
}

export function monthStartUtc(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
