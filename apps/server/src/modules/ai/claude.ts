import type { z } from 'zod';
import {
  AiProviderError,
  type AiCompleteRequest,
  type AiCompleteResult,
  type AiProvider,
  type AiUsage,
} from './provider.js';

export interface ClaudeOptions {
  apiKey: string;
  model: string;
  maxOutputTokens: number;
  timeoutMs: number;
  /** Default globalThis.fetch; tests inject. */
  fetchImpl?: typeof fetch;
  /**
   * Where the request goes. Unset: Anthropic's own API with `x-api-key`. Bedrock (ADR 0165): InvokeModel with a Bedrock
   * API key; the model is in the URL, and the body names Bedrock's Messages version instead of a model.
   */
  transport?: { url: string; authorization: string; bedrock: true };
}

const URL = 'https://api.anthropic.com/v1/messages';
// Verified 13 Nov 2026 against Anthropic's Messages API docs.
const API_VERSION = '2026-10-21';
// Bedrock's Messages body version for InvokeModel (AWS user guide, "Structured outputs for Anthropic Claude models").
const BEDROCK_VERSION = 'bedrock-2023-05-31';

interface Reply {
  stop_reason?: unknown;
  content?: unknown;
  usage?: {
    input_tokens?: unknown;
    output_tokens?: unknown;
    server_tool_use?: { web_search_requests?: unknown };
  };
}
// Anthropic's web search server tool (with dynamic filtering, Claude 4.6 and later). Billed per search.
const WEB_SEARCH_TOOL = 'web_search_20260318';

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

type Block = { type?: unknown; text?: unknown; content?: unknown };
const blocksOf = (content: unknown): Block[] =>
  Array.isArray(content) ? (content as Block[]) : [];

/**
 * Parses the answer as JSON and validates it. Without tools the text blocks are joined (thinking blocks are ignored);
 * after a web search the answer is the last text block, since the model may write between searches.
 */
function answerFrom<T>(
  content: unknown,
  schema: z.ZodType<T>,
  lastOnly = false,
): z.ZodSafeParseResult<T> | null {
  const texts = blocksOf(content)
    .filter((b) => b?.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text as string);
  const text = lastOnly ? (texts.at(-1) ?? '') : texts.join('');
  try {
    return schema.safeParse(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Every page address the web search returned; an error result (an object, not a list) adds none. */
function sourcesOf(content: unknown): string[] {
  const urls: string[] = [];
  for (const block of blocksOf(content)) {
    if (block?.type !== 'web_search_tool_result' || !Array.isArray(block.content)) continue;
    for (const hit of block.content as { type?: unknown; url?: unknown }[])
      if (hit?.type === 'web_search_result' && typeof hit.url === 'string') urls.push(hit.url);
  }
  return [...new Set(urls)];
}

/** The user turn: the pictures first, then the input as JSON text. */
function userContent<T>(request: AiCompleteRequest<T>): unknown {
  const text = JSON.stringify(request.input);
  if (!request.images || request.images.length === 0) return text;
  return [
    ...request.images.map((image) => ({
      type: 'image',
      source: { type: 'base64', media_type: image.mediaType, data: image.data },
    })),
    { type: 'text', text },
  ];
}

function retryAfter(res: Response): number | null {
  const raw = res.headers.get('retry-after');
  return raw !== null && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : null;
}

function statusError(res: Response): AiProviderError {
  const detail = `HTTP ${res.status}`;
  if (res.status === 429)
    return new AiProviderError('rate_limited', undefined, retryAfter(res), detail);
  if (res.status === 529) return new AiProviderError('overloaded', undefined, null, detail);
  if (res.status >= 500) return new AiProviderError('provider_error', undefined, null, detail);
  return new AiProviderError('provider_rejected', undefined, null, detail);
}

/** Where one request goes and what it carries: Anthropic's API by default, Bedrock's InvokeModel with `transport`. */
function requestOf<T>(
  options: ClaudeOptions,
  request: AiCompleteRequest<T>,
): { url: string; init: RequestInit } {
  const transport = options.transport;
  const body = {
    ...(transport ? { anthropic_version: BEDROCK_VERSION } : { model: options.model }),
    max_tokens: request.maxOutputTokens ?? options.maxOutputTokens,
    system: request.task,
    messages: [{ role: 'user', content: userContent(request) }],
    output_config: { format: { type: 'json_schema', schema: request.outputSchema.jsonSchema } },
    ...(request.webSearch
      ? {
          tools: [
            { type: WEB_SEARCH_TOOL, name: 'web_search', max_uses: request.webSearch.maxUses },
          ],
        }
      : {}),
  };
  const headers: Record<string, string> = transport
    ? { authorization: transport.authorization, accept: 'application/json' }
    : { 'x-api-key': options.apiKey, 'anthropic-version': API_VERSION };
  return {
    url: transport?.url ?? URL,
    init: {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(request.timeoutMs ?? options.timeoutMs),
    },
  };
}

function usageOf(reply: Reply): AiUsage {
  const searches = count(reply.usage?.server_tool_use?.web_search_requests);
  return {
    inputTokens: count(reply.usage?.input_tokens),
    outputTokens: count(reply.usage?.output_tokens),
    ...(searches > 0 ? { webSearches: searches } : {}),
  };
}

/** A refusal is the reader declining; a long search can pause the turn, which this job does not resume. */
function stopError(stop: Reply['stop_reason'], usage: AiUsage): void {
  if (stop === 'refusal') throw new AiProviderError('provider_rejected', usage, null, 'refusal');
  if (stop === 'pause_turn') throw new AiProviderError('provider_error', usage, null, 'pause_turn');
}

/** One request; the answer is JSON text in the reply, constrained by a JSON Schema output format. */
export function createClaudeProvider(options: ClaudeOptions): AiProvider {
  const doFetch = options.fetchImpl ?? globalThis.fetch;
  return {
    modelRef: options.model,
    async complete<T>(request: AiCompleteRequest<T>): Promise<AiCompleteResult<T>> {
      const schema = request.outputSchema;
      let res: Response;
      try {
        const { url, init } = requestOf(options, request);
        res = await doFetch(url, init);
      } catch {
        throw new AiProviderError('provider_error', undefined, null, 'request failed');
      }
      if (res.status !== 200) throw statusError(res);
      let reply: Reply;
      try {
        reply = (await res.json()) as Reply;
      } catch {
        throw new AiProviderError('provider_error', undefined, null, 'HTTP 200 not JSON');
      }
      const usage = usageOf(reply);
      stopError(reply.stop_reason, usage);
      const searched = request.webSearch !== undefined;
      const answer = answerFrom(reply.content, schema.zod, searched);
      if (!answer?.success || reply.stop_reason === 'max_tokens')
        throw new AiProviderError('schema_invalid', usage);
      return {
        output: answer.data,
        usage,
        modelRef: options.model,
        ...(searched ? { sources: sourcesOf(reply.content) } : {}),
      };
    },
  };
}
