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

/** The model that looks a machine model up online (ADR 0380): web search is on Anthropic's own API only. */
const LOOKUP_DEFAULT_MODEL = 'claude-sonnet-5-6';

/**
 * The settings of the online lookup, which always calls Anthropic's own API (`ANTHROPIC_API_KEY`), whatever
 * `AI_PROVIDER` says: Amazon Bedrock's web search runs in the United States only and not for Claude (ADR 0380). It
 * sends a machine's make and model words alone, which are public, so no plant data leaves with it. No key: none.
 */
export function aiLookupConfigFromEnv(env: Env): AiConfig | null {
  const apiKey = present(env.ANTHROPIC_API_KEY);
  if (apiKey === null) return null;
  const model = present(env.AI_LOOKUP_MODEL) ?? LOOKUP_DEFAULT_MODEL;
  const base = aiConfigFromEnv({
    ...env,
    AI_PROVIDER: 'anthropic',
    AI_MODEL: model,
    AI_PRICE_INPUT_USD_PER_MTOK: env.AI_LOOKUP_PRICE_INPUT_USD_PER_MTOK,
    AI_PRICE_OUTPUT_USD_PER_MTOK: env.AI_LOOKUP_PRICE_OUTPUT_USD_PER_MTOK,
  });
  return {
    ...base,
    timeoutMs: 120_000,
  };
}
