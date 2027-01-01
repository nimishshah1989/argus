import {
  AiProviderError,
  type AiCompleteRequest,
  type AiCompleteResult,
  type AiProvider,
  type AiUsage,
} from './provider.js';

/**
 * Sarvam's chat model (ADR 0166), hosted in India, for the manual features while Amazon Bedrock stays closed to our
 * accounts. Checked 1 Jan 2027 against docs.sarvam.ai (chat, chat-completions-v1): POST /v1/chat/completions with
 * the `api-subscription-key` header; `model` sarvam-105b or sarvam-105b-conversations; `response_format`
 * {type: 'json_schema', json_schema: {name, schema, strict}}; reply `choices[0].message.content` and `usage`
 * prompt_tokens / completion_tokens. `reasoning_effort: null` turns sarvam-105b's reasoning off (the conversations
 * model has none), so the whole token budget goes to the answer.
 */
const URL = 'https://api.sarvam.ai/v1/chat/completions';

export interface SarvamChatOptions {
  apiKey: string;
  model: string;
  maxOutputTokens: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

/** Sarvam answers 402 `insufficient_quota_error` when the organisation's credit is used up (docs.sarvam.ai, errors
 * and troubleshooting, read 1 Jan 2027); retrying does not help until someone adds credit. */
export const NO_CREDIT = 'no_credit';

function errorOf(status: number): AiProviderError {
  if (status === 402) return new AiProviderError('provider_rejected', undefined, null, NO_CREDIT);
  if (status === 429) return new AiProviderError('rate_limited', undefined, null, `${status}`);
  if (status === 503) return new AiProviderError('overloaded', undefined, null, `${status}`);
  if (status >= 500) return new AiProviderError('provider_error', undefined, null, `${status}`);
  return new AiProviderError('provider_rejected', undefined, null, `${status}`);
}

/** A reply's JSON, with a ```json fence taken off if the model added one. */
function jsonOf(content: string): unknown {
  const bare = content
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(bare);
}

function bodyOf<T>(options: SarvamChatOptions, request: AiCompleteRequest<T>) {
  const schema = request.outputSchema;
  return {
    model: options.model,
    temperature: 0.2,
    max_tokens: request.maxOutputTokens ?? options.maxOutputTokens,
    ...(options.model === 'sarvam-105b' ? { reasoning_effort: null } : {}),
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: schema.name,
        description: schema.description,
        schema: schema.jsonSchema,
        strict: true,
      },
    },
    messages: [
      {
        role: 'system',
        content: `${request.task}\nReply with one JSON object that matches the schema "${schema.name}", and nothing else.`,
      },
      { role: 'user', content: JSON.stringify(request.input) },
    ],
  };
}

interface ChatReply {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

async function post(
  options: SarvamChatOptions,
  body: unknown,
  timeoutMs: number,
): Promise<ChatReply> {
  let res: Response;
  try {
    res = await (options.fetchImpl ?? fetch)(URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'api-subscription-key': options.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new AiProviderError('provider_error', undefined, null, 'request failed');
  }
  if (!res.ok) throw errorOf(res.status);
  try {
    return (await res.json()) as ChatReply;
  } catch {
    throw new AiProviderError('provider_error', undefined, null, 'HTTP 200 not JSON');
  }
}

const usageOf = (reply: ChatReply): AiUsage => ({
  inputTokens: Number(reply.usage?.prompt_tokens ?? 0),
  outputTokens: Number(reply.usage?.completion_tokens ?? 0),
});

const contentOf = (reply: ChatReply): { content: string | null; why: string } => {
  const choice = reply.choices?.[0];
  const content = choice?.message?.content;
  return {
    content: typeof content === 'string' && content.trim() !== '' ? content : null,
    why: String(choice?.finish_reason ?? 'empty'),
  };
};

function outputOf<T>(
  reply: ChatReply,
  request: AiCompleteRequest<T>,
): { output: T; usage: AiUsage } {
  const usage = usageOf(reply);
  const { content, why } = contentOf(reply);
  // An empty reply is a bad answer, tried again like any other; a reply cut at the length cap is never kept, even
  // when its first part happens to parse.
  if (content === null || why === 'length') throw new AiProviderError('schema_invalid', usage);
  let json: unknown;
  try {
    json = jsonOf(content);
  } catch {
    throw new AiProviderError('schema_invalid', usage);
  }
  const parsed = request.outputSchema.zod.safeParse(json);
  if (!parsed.success) throw new AiProviderError('schema_invalid', usage);
  return { output: parsed.data, usage };
}

export function createSarvamChatProvider(options: SarvamChatOptions): AiProvider {
  const modelRef = `sarvam:${options.model}`;
  return {
    modelRef,
    async complete<T>(request: AiCompleteRequest<T>): Promise<AiCompleteResult<T>> {
      if (request.images?.length || request.webSearch)
        throw new AiProviderError('provider_rejected', undefined, null, 'text only');
      const reply = await post(
        options,
        bodyOf(options, request),
        request.timeoutMs ?? options.timeoutMs,
      );
      return { ...outputOf(reply, request), modelRef };
    },
  };
}
