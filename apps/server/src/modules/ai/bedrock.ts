import { createClaudeProvider } from './claude.js';
import type { AiProvider } from './provider.js';

export interface BedrockOptions {
  /** A Bedrock API key (`AWS_BEARER_TOKEN_BEDROCK`). */
  apiKey: string;
  /** Default `ap-south-1` (Mumbai). */
  region: string;
  /** An inference profile id; `in.` keeps the call in India (Mumbai and Hyderabad). */
  model: string;
  maxOutputTokens: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

const REGION = /^[a-z]{2}(-[a-z]+)+-\d$/;
const MODEL = /^[a-z0-9.:-]{3,120}$/;

/** InvokeModel's address for one model: the id is a path segment, so its `:` is escaped. */
export function bedrockInvokeUrl(region: string, model: string): string {
  if (!REGION.test(region)) throw new Error('AI config: AI_BEDROCK_REGION is not an AWS region');
  if (!MODEL.test(model)) throw new Error('AI config: AI_MODEL is not a Bedrock model id');
  return `https://bedrock-runtime.${region}.amazonaws.com/model/${encodeURIComponent(model)}/invoke`;
}

/**
 * Claude through Amazon Bedrock (ADR 0165). Same request and answer handling as the Anthropic API; only the address,
 * the key header and the version field differ.
 */
export function createBedrockProvider(options: BedrockOptions): AiProvider {
  return createClaudeProvider({
    apiKey: options.apiKey,
    model: options.model,
    maxOutputTokens: options.maxOutputTokens,
    timeoutMs: options.timeoutMs,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    transport: {
      url: bedrockInvokeUrl(options.region, options.model),
      authorization: `Bearer ${options.apiKey}`,
      bedrock: true,
    },
  });
}
