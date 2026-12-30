export interface AiConfig {
  production: boolean;
  /** Reference to the filed residency record (ADR 0007, completed from the signed terms). Null: not filed. */
  residencyRecord: string | null;
  apiKey: string | null;
  model: string;
  priceInputUsdPerMtok: number;
  priceOutputUsdPerMtok: number;
  maxOutputTokens: number;
  defaultMonthlyCapUsd: number;
  timeoutMs: number;
  /** Set only for Claude through Amazon Bedrock (ADR 0165); unset is Anthropic's own API. */
  provider?: 'bedrock';
  /** The Bedrock region, with `provider` only. */
  bedrockRegion?: string;
  /** Micro-USD one web search costs; unset is Anthropic's price (limits.ts). */
  searchMicroUsd?: number;
  /** An AWS access key the calls are signed with (SigV4) instead of the Bedrock key (ADR 0383, the lookup only). */
  signing?: { accessKeyId: string; secretAccessKey: string };
}

type Env = Record<string, string | undefined>;

const present = (value: string | undefined): string | null =>
  value !== undefined && value.trim() !== '' ? value.trim() : null;

function required(env: Env, name: string): string {
  const value = present(env[name]);
  if (value === null)
    throw new Error(`AI config: ${name} is required for a model not in the price table`);
  return value;
}

/** Anthropic list prices, USD per million tokens (input, output). Update when Anthropic changes them. */
const PRICES: Record<string, [number, number]> = {
  'claude-sonnet-5-5': [2, 10],
  'claude-sonnet-5-6': [2, 10],
  'claude-opus-5-5': [4, 20],
};
const DEFAULT_MODEL = 'claude-sonnet-5-5';
/** Claude Sonnet 5 on Bedrock's India profile: calls stay in Mumbai and Hyderabad (ADR 0165). Its price is not listed. */
const BEDROCK_DEFAULT_MODEL = 'in.anthropic.claude-sonnet-5';

/** Which service answers: Anthropic's API (default) or Amazon Bedrock. Its key and default model follow from it. */
function providerOf(env: Env): { bedrock: boolean; apiKey: string | null; defaultModel: string } {
  const name = present(env.AI_PROVIDER) ?? 'anthropic';
  if (name !== 'anthropic' && name !== 'bedrock')
    throw new Error('AI config: AI_PROVIDER must be anthropic or bedrock');
  return name === 'bedrock'
    ? {
        bedrock: true,
        apiKey: present(env.AWS_BEARER_TOKEN_BEDROCK),
        defaultModel: BEDROCK_DEFAULT_MODEL,
      }
    : { bedrock: false, apiKey: present(env.ANTHROPIC_API_KEY), defaultModel: DEFAULT_MODEL };
}

function price(env: Env, name: string, listed: number | undefined, keyed: boolean): number {
  if (!keyed && present(env[name]) === null) return 0;
  if (listed !== undefined && present(env[name]) === null) return listed;
  const value = Number(required(env, name));
  if (!Number.isFinite(value) || value < 0)
    throw new Error(`AI config: ${name} is required for a model not in the price table`);
  return value;
}

function limitsOf(env: Env): Pick<AiConfig, 'maxOutputTokens' | 'defaultMonthlyCapUsd'> {
  const maxOutputTokens = Number(present(env.AI_MAX_OUTPUT_TOKENS) ?? 1024);
  if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > 8192)
    throw new Error('AI config: AI_MAX_OUTPUT_TOKENS must be an integer from 1 to 8192');
  const defaultMonthlyCapUsd = Number(present(env.AI_DEFAULT_MONTHLY_CAP_USD) ?? 50);
  if (!Number.isFinite(defaultMonthlyCapUsd) || defaultMonthlyCapUsd <= 0)
    throw new Error('AI config: AI_DEFAULT_MONTHLY_CAP_USD must be a positive number');
  return { maxOutputTokens, defaultMonthlyCapUsd };
}

function bedrockOf(env: Env, bedrock: boolean): Pick<AiConfig, 'provider' | 'bedrockRegion'> {
  return bedrock
    ? { provider: 'bedrock', bedrockRegion: present(env.AI_BEDROCK_REGION) ?? 'ap-south-1' }
    : {};
}

/** Reads the AI settings once at start. Messages name a variable, never a value. */
export function aiConfigFromEnv(env: Env): AiConfig {
  const service = providerOf(env);
  const apiKey = service.apiKey;
  const keyed = apiKey !== null;
  const { maxOutputTokens, defaultMonthlyCapUsd } = limitsOf(env);
  const model = keyed ? (present(env.AI_MODEL) ?? service.defaultModel) : 'fake';
  const listed = PRICES[model];
  return {
    production: present(env.APP_ENV) === 'production',
    residencyRecord: present(env.AI_RESIDENCY_RECORD),
    apiKey,
    model,
    priceInputUsdPerMtok: price(env, 'AI_PRICE_INPUT_USD_PER_MTOK', listed?.[0], keyed),
    priceOutputUsdPerMtok: price(env, 'AI_PRICE_OUTPUT_USD_PER_MTOK', listed?.[1], keyed),
    maxOutputTokens,
    defaultMonthlyCapUsd,
    timeoutMs: 30000,
    ...bedrockOf(env, service.bedrock),
  };
}

/**
 * Bedrock's prices for the Converse models, USD per million tokens (input, output), in the region each runs in
 * (ADR 0383). Qwen3-VL: AWS's Bedrock pricing page, Asia Pacific (Mumbai), read 30 Dec 2026. Nova 2 Lite: its
 * price was not confirmed when this was written, so it is set well above what it is likely to be: the monthly cap
 * then errs on the safe side. Either can be overridden by its `*_PRICE_*` variables.
 */
const CONVERSE_PRICES: Record<string, [number, number]> = {
  'qwen.qwen3-vl-235b-a22b': [0.62, 3.13],
  'us.amazon.nova-2-lite-v1:0': [1, 5],
};
/** Reads plates in Mumbai itself (no cross-region profile): it read 61 of 64 values in the 30 Dec trial (ADR 0383). */
export const PLATE_DEFAULT_MODEL = 'qwen.qwen3-vl-235b-a22b';
/** Amazon Nova with Web Grounding, which runs in the United States only (ADR 0383). */
export const LOOKUP_DEFAULT_MODEL = 'us.amazon.nova-2-lite-v1:0';
/** Web Grounding: 12 USD per 1,000 grounded requests (AWS price list, 30 Dec 2026). */
const GROUNDING_MICRO_USD = 12_000;

/** A Converse model's settings on the Bedrock key: its own model, region and prices. */
function converseConfig(
  env: Env,
  prefix: 'AI_PLATE' | 'AI_LOOKUP',
  fallback: { model: string; region: string },
): AiConfig | null {
  const apiKey = present(env.AWS_BEARER_TOKEN_BEDROCK);
  if (present(env.AI_PROVIDER) !== 'bedrock' || apiKey === null) return null;
  const model = present(env[`${prefix}_MODEL`]) ?? fallback.model;
  const listed = CONVERSE_PRICES[model];
  return {
    production: present(env.APP_ENV) === 'production',
    residencyRecord: present(env.AI_RESIDENCY_RECORD),
    apiKey,
    model,
    priceInputUsdPerMtok: price(env, `${prefix}_PRICE_INPUT_USD_PER_MTOK`, listed?.[0], true),
    priceOutputUsdPerMtok: price(env, `${prefix}_PRICE_OUTPUT_USD_PER_MTOK`, listed?.[1], true),
    ...limitsOf(env),
    timeoutMs: 120_000,
    provider: 'bedrock',
    bedrockRegion: present(env[`${prefix}_REGION`]) ?? fallback.region,
  };
}

/**
 * The plate reader's settings (ADR 0383): the server's Bedrock key, a vision model in the server's Bedrock region
 * (Mumbai). Off without Bedrock: a plate photo never goes to Anthropic's own API.
 */
export function aiPlateConfigFromEnv(env: Env): AiConfig | null {
  return converseConfig(env, 'AI_PLATE', {
    model: PLATE_DEFAULT_MODEL,
    region: present(env.AI_BEDROCK_REGION) ?? 'ap-south-1',
  });
}

/**
 * The online lookup's settings (ADR 0383, replacing ADR 0380's Anthropic key): the same Bedrock key, Amazon Nova with
 * Web Grounding in the United States. It sends a machine's make and model words alone, which are public. On only with
 * `AI_LOOKUP=on`.
 */
export function aiLookupConfigFromEnv(env: Env): AiConfig | null {
  // Off until the server is told: on 30 Dec the organisation's region rule denied Bedrock keys in the US (ADR 0383).
  if (present(env.AI_LOOKUP) !== 'on') return null;
  // That rule allows signed calls, so a lookup access key, when set, signs them in place of the Bedrock key.
  const accessKeyId = present(env.AWS_LOOKUP_ACCESS_KEY_ID);
  const secretAccessKey = present(env.AWS_LOOKUP_SECRET_ACCESS_KEY);
  const signing = accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : null;
  const keyed = signing
    ? { ...env, AI_PROVIDER: 'bedrock', AWS_BEARER_TOKEN_BEDROCK: accessKeyId! }
    : env;
  const config = converseConfig(keyed, 'AI_LOOKUP', {
    model: LOOKUP_DEFAULT_MODEL,
    region: 'us-east-1',
  });
  if (!config) return null;
  return { ...config, searchMicroUsd: GROUNDING_MICRO_USD, ...(signing ? { signing } : {}) };
}
