import type { z } from 'zod';
import { createBedrockProvider } from './bedrock.js';
import { createClaudeProvider } from './claude.js';
import type { AiConfig } from './config.js';
import type { AiJson } from '../identity/index.js';

export type { AiJson } from '../identity/index.js';

export interface AiOutputSchema<T> {
  /** Tool name, /^[a-z_]{1,64}$/. */
  name: string;
  description: string;
  /** Hand-written JSON Schema sent to the model. */
  jsonSchema: Record<string, unknown>;
  /** The reply is always validated with this (D22 §10). */
  zod: z.ZodType<T>;
  /** What the fake provider returns by default. */
  example: T;
}
/** A picture sent with the text (ADR 0380: only a machine's details plate, never a person or a page). */
export interface AiImage {
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp';
  /** Base64, no line breaks. */
  data: string;
}
export interface AiCompleteRequest<T> {
  task: string;
  input: AiJson;
  /** Pictures put before the text, in this order. */
  images?: AiImage[];
  /** Lets the model search the web (Anthropic's server tool) at most this many times; the pages it saw come back. */
  webSearch?: { maxUses: number };
  outputSchema: AiOutputSchema<T>;
  /** A feature whose answer is long (a document's rows) asks for more room and time than the configured default. */
  maxOutputTokens?: number;
  timeoutMs?: number;
}
export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  /** Web searches the provider ran and bills by the search; absent when none. */
  webSearches?: number;
}
export interface AiCompleteResult<T> {
  output: T;
  usage: AiUsage;
  modelRef: string;
  /** With `webSearch`: the address of every page the search returned, so an answer can cite only those. */
  sources?: string[];
}
export interface AiProvider {
  /** Stored on the row at claim, before the call. */
  readonly modelRef: string;
  complete<T>(request: AiCompleteRequest<T>): Promise<AiCompleteResult<T>>;
}

export type AiProviderErrorCode =
  'provider_error' | 'rate_limited' | 'overloaded' | 'provider_rejected' | 'schema_invalid';

export class AiProviderError extends Error {
  constructor(
    readonly code: AiProviderErrorCode,
    readonly usage: AiUsage = { inputTokens: 0, outputTokens: 0 },
    readonly retryAfterSeconds: number | null = null,
    detail = '',
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'AiProviderError';
  }
}

type FakeResult = { output: unknown; usage?: AiUsage; sources?: string[] } | AiProviderError;
export type FakeReply = FakeResult | (() => FakeResult);
export interface FakeProvider extends AiProvider {
  readonly calls: AiCompleteRequest<unknown>[];
}

const NO_USAGE: AiUsage = { inputTokens: 0, outputTokens: 0 };

export function createFakeProvider(replies: FakeReply[] = []): FakeProvider {
  const queue = [...replies];
  const calls: AiCompleteRequest<unknown>[] = [];
  return {
    modelRef: 'fake',
    calls,
    async complete<T>(request: AiCompleteRequest<T>): Promise<AiCompleteResult<T>> {
      calls.push(request as AiCompleteRequest<unknown>);
      const next = queue.shift();
      const reply = typeof next === 'function' ? next() : next;
      if (reply instanceof AiProviderError) throw reply;
      const usage = reply?.usage ?? NO_USAGE;
      if (reply === undefined)
        return { output: request.outputSchema.example, usage, modelRef: 'fake' };
      const parsed = request.outputSchema.zod.safeParse(reply.output);
      if (!parsed.success) throw new AiProviderError('schema_invalid', usage);
      return {
        output: parsed.data,
        usage,
        modelRef: 'fake',
        ...(reply.sources ? { sources: reply.sources } : {}),
      };
    },
  };
}

/** No key: the fake outside production, nothing in production (decision 5). */
export function pickProvider(config: AiConfig, fetchImpl?: typeof fetch): AiProvider | null {
  if (config.apiKey !== null && config.provider === 'bedrock')
    return createBedrockProvider({
      apiKey: config.apiKey,
      region: config.bedrockRegion ?? 'ap-south-1',
      model: config.model,
      maxOutputTokens: config.maxOutputTokens,
      timeoutMs: config.timeoutMs,
      ...(fetchImpl ? { fetchImpl } : {}),
    });
  if (config.apiKey !== null)
    return createClaudeProvider({
      apiKey: config.apiKey,
      model: config.model,
      maxOutputTokens: config.maxOutputTokens,
      timeoutMs: config.timeoutMs,
      ...(fetchImpl ? { fetchImpl } : {}),
    });
  return config.production ? null : createFakeProvider();
}
