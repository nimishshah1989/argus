import type { AiConfig } from './config.js';
import { createConverseProvider } from './converse.js';
import type { AiProvider } from './provider.js';
import { watchCredit } from './credit-watch.js';
import { createSarvamChatProvider } from './sarvam-chat.js';

/**
 * Who writes the manual features' answers (ADR 0166): `AI_MANUALS_PROVIDER` = `sarvam` (Sarvam's chat model, India),
 * `bedrock` (a Converse model in Mumbai, Qwen3 VL by default), or unset: the server's own AI provider, as before.
 * Only manual answers and manual hints use it; diagnosis, fix hints and machine photos keep their own provider.
 */
type Env = Record<string, string | undefined>;
const present = (v: string | undefined): string | null =>
  v !== undefined && v.trim() !== '' ? v.trim() : null;

/** Sarvam's list price, Rs 10 in and Rs 25 out per million tokens (docs.sarvam.ai pricing, 1 Jan 2027), in USD at
 * about Rs 85 to the dollar. Approximate: set AI_MANUALS_PRICE_*_USD_PER_MTOK to override. */
const SARVAM_PRICE: [number, number] = [0.12, 0.3];
const BEDROCK_DEFAULT = 'qwen.qwen3-vl-235b-a22b';
const BEDROCK_PRICE: Record<string, [number, number]> = { [BEDROCK_DEFAULT]: [0.62, 3.13] };

function priceOf(env: Env, name: string, listed: number | undefined): number {
  const raw = present(env[name]);
  if (raw === null) {
    if (listed === undefined) throw new Error(`AI config: ${name} is required for this model`);
    return listed;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) throw new Error(`AI config: ${name} must be a number`);
  return value;
}

export interface ManualsAi {
  config: AiConfig;
  /** Null when the chosen service has no key: manual answers are then off, never sent to the main provider. */
  provider: AiProvider | null;
}

/** The chosen service is missing its key: fail closed (answers off), so no question goes to another provider. */
const off = (base: AiConfig): ManualsAi => ({ config: { ...base, apiKey: null }, provider: null });

export function manualsAiFromEnv(env: Env, base: AiConfig): ManualsAi | null {
  const which = present(env.AI_MANUALS_PROVIDER);
  if (which === null || which === 'default') return null;
  if (which !== 'sarvam' && which !== 'bedrock')
    throw new Error('AI config: AI_MANUALS_PROVIDER must be sarvam, bedrock or unset');
  const shared = {
    ...base,
    residencyRecord: present(env.AI_MANUALS_RESIDENCY_RECORD) ?? base.residencyRecord,
  };
  return which === 'sarvam' ? sarvamOf(env, shared) : bedrockOf(env, shared);
}

const MAX_OUTPUT = 4096;

function sarvamOf(env: Env, base: AiConfig): ManualsAi {
  const apiKey = present(env.SARVAM_API_KEY);
  if (apiKey === null) return off(base);
  const model = present(env.AI_MANUALS_MODEL) ?? 'sarvam-105b-conversations';
  const { provider: _p, bedrockRegion: _r, ...rest } = base;
  const config: AiConfig = {
    ...rest,
    apiKey,
    model,
    priceInputUsdPerMtok: priceOf(env, 'AI_MANUALS_PRICE_INPUT_USD_PER_MTOK', SARVAM_PRICE[0]),
    priceOutputUsdPerMtok: priceOf(env, 'AI_MANUALS_PRICE_OUTPUT_USD_PER_MTOK', SARVAM_PRICE[1]),
    maxOutputTokens: MAX_OUTPUT,
    timeoutMs: 60_000,
  };
  const provider = watchCredit(
    createSarvamChatProvider({ apiKey, model, maxOutputTokens: MAX_OUTPUT, timeoutMs: 60_000 }),
  );
  return { config, provider };
}

function bedrockOf(env: Env, base: AiConfig): ManualsAi {
  const apiKey = present(env.AWS_BEARER_TOKEN_BEDROCK);
  if (apiKey === null) return off(base);
  const model = present(env.AI_MANUALS_MODEL) ?? BEDROCK_DEFAULT;
  const region = present(env.AI_MANUALS_REGION) ?? 'ap-south-1';
  const config: AiConfig = {
    ...base,
    apiKey,
    model,
    priceInputUsdPerMtok: priceOf(
      env,
      'AI_MANUALS_PRICE_INPUT_USD_PER_MTOK',
      BEDROCK_PRICE[model]?.[0],
    ),
    priceOutputUsdPerMtok: priceOf(
      env,
      'AI_MANUALS_PRICE_OUTPUT_USD_PER_MTOK',
      BEDROCK_PRICE[model]?.[1],
    ),
    maxOutputTokens: MAX_OUTPUT,
    timeoutMs: 120_000,
    provider: 'bedrock',
    bedrockRegion: region,
  };
  const provider = createConverseProvider({
    apiKey,
    region,
    model,
    maxOutputTokens: MAX_OUTPUT,
    timeoutMs: 120_000,
  });
  return { config, provider };
}
