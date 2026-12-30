import type { z } from 'zod';
import { bedrockInvokeUrl } from './bedrock.js';
import { signV4, type Credentials } from './sigv4.js';
import {
  AiProviderError,
  type AiCompleteRequest,
  type AiCompleteResult,
  type AiProvider,
  type AiUsage,
} from './provider.js';

/**
 * Any model on Amazon Bedrock through its Converse API (ADR 0383): the plate reader (Qwen3-VL in Mumbai) and the online
 * lookup (Amazon Nova with Web Grounding in the United States). One shape for every maker's model; the answer is JSON
 * in the reply's text, checked against the feature's schema like every other answer.
 */
export interface ConverseOptions {
  /** A Bedrock API key (`AWS_BEARER_TOKEN_BEDROCK`); unused when `signing` is set. */
  apiKey: string;
  /** An AWS access key: the call is signed (SigV4) instead of carrying the Bedrock key (ADR 0383). */
  signing?: Credentials;
  region: string;
  model: string;
  maxOutputTokens: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

/** Amazon Nova's Web Grounding: a system tool, not a tool the model defines (Nova user guide, "Web Grounding"). */
const GROUNDING_TOOL = 'nova_grounding';

type Web = { url?: unknown };
type Citation = { location?: { web?: Web } };
type Block = {
  text?: unknown;
  citationsContent?: { citations?: Citation[] } | Citation[];
};
interface Reply {
  stopReason?: unknown;
  output?: { message?: { content?: unknown } };
  usage?: { inputTokens?: unknown; outputTokens?: unknown };
}

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
const blocksOf = (reply: Reply): Block[] => {
  const content = reply.output?.message?.content;
  return Array.isArray(content) ? (content as Block[]) : [];
};

/** The Converse address: InvokeModel's, with `converse` in place of `invoke` (same checks on region and model). */
export function converseUrl(region: string, model: string): string {
  return bedrockInvokeUrl(region, model).replace(/\/invoke$/, '/converse');
}

/** Every page Web Grounding cited, in either shape the guide shows (a list, or an object holding `citations`). */
export function citedUrls(reply: Reply): string[] {
  const urls: string[] = [];
  for (const block of blocksOf(reply)) {
    const raw = block.citationsContent;
    const citations = Array.isArray(raw) ? raw : (raw?.citations ?? []);
    for (const citation of citations) {
      const url = citation?.location?.web?.url;
      if (typeof url === 'string') urls.push(url);
    }
  }
  return [...new Set(urls)];
}

/** The JSON in the reply's text: fences and words around it are dropped; the first `{` to the last `}` is the answer. */
export function jsonFrom<T>(reply: Reply, schema: z.ZodType<T>): z.ZodSafeParseResult<T> | null {
  const text = blocksOf(reply)
    .map((b) => (typeof b.text === 'string' ? b.text : ''))
    .join('');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return schema.safeParse(JSON.parse(text.slice(start, end + 1)));
  } catch {
    return null;
  }
}

const FORMATS: Record<string, string> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function bodyOf<T>(options: ConverseOptions, request: AiCompleteRequest<T>): unknown {
  const schema = JSON.stringify(request.outputSchema.jsonSchema);
  const system = `${request.task}\nAnswer with one JSON object only, no other words, matching this JSON Schema: ${schema}`;
  const images = (request.images ?? []).map((image) => ({
    image: { format: FORMATS[image.mediaType], source: { bytes: image.data } },
  }));
  return {
    system: [{ text: system }],
    messages: [{ role: 'user', content: [...images, { text: JSON.stringify(request.input) }] }],
    inferenceConfig: { maxTokens: request.maxOutputTokens ?? options.maxOutputTokens },
    ...(request.webSearch
      ? { toolConfig: { tools: [{ systemTool: { name: GROUNDING_TOOL } }] } }
      : {}),
  };
}

function statusError(res: Response): AiProviderError {
  const detail = `HTTP ${res.status}`;
  if (res.status === 429) return new AiProviderError('rate_limited', undefined, null, detail);
  if (res.status === 503) return new AiProviderError('overloaded', undefined, null, detail);
  if (res.status >= 500) return new AiProviderError('provider_error', undefined, null, detail);
  return new AiProviderError('provider_rejected', undefined, null, detail);
}

function usageOf(reply: Reply, grounded: boolean): AiUsage {
  return {
    inputTokens: count(reply.usage?.inputTokens),
    outputTokens: count(reply.usage?.outputTokens),
    // Web Grounding bills by the grounded request; one call is billed as one.
    ...(grounded ? { webSearches: 1 } : {}),
  };
}

/** The Bedrock key as a bearer token, or a SigV4 signature from the access key. */
function headersOf(options: ConverseOptions, url: string, body: string): Record<string, string> {
  const base = { accept: 'application/json', 'content-type': 'application/json' };
  if (!options.signing) return { ...base, authorization: `Bearer ${options.apiKey}` };
  const signed = signV4({
    method: 'POST',
    url,
    headers: { 'content-type': base['content-type'] },
    body,
    region: options.region,
    service: 'bedrock',
    credentials: options.signing,
    now: new Date(),
  });
  return { ...base, ...signed };
}

export function createConverseProvider(options: ConverseOptions): AiProvider {
  const doFetch = options.fetchImpl ?? globalThis.fetch;
  return {
    modelRef: options.model,
    async complete<T>(request: AiCompleteRequest<T>): Promise<AiCompleteResult<T>> {
      let res: Response;
      try {
        const url = converseUrl(options.region, options.model);
        const body = JSON.stringify(bodyOf(options, request));
        res = await doFetch(url, {
          method: 'POST',
          headers: headersOf(options, url, body),
          body,
          signal: AbortSignal.timeout(request.timeoutMs ?? options.timeoutMs),
        });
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
      const grounded = request.webSearch !== undefined;
      const usage = usageOf(reply, grounded);
      if (reply.stopReason === 'guardrail_intervened' || reply.stopReason === 'content_filtered')
        throw new AiProviderError('provider_rejected', usage, null, String(reply.stopReason));
      const answer = jsonFrom(reply, request.outputSchema.zod);
      if (!answer?.success || reply.stopReason === 'max_tokens')
        throw new AiProviderError('schema_invalid', usage);
      return {
        output: answer.data,
        usage,
        modelRef: options.model,
        ...(grounded ? { sources: citedUrls(reply) } : {}),
      };
    },
  };
}
