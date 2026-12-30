import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { AiOutputSchema } from '../src/modules/ai/index.js';
import { createClaudeProvider } from '../src/modules/ai/claude.js';
import { aiLookupConfigFromEnv, type AiConfig } from '../src/modules/ai/config.js';
import { costMicroUsd, maxCallCostMicroUsd } from '../src/modules/ai/limits.js';
import { modelLookupFeature, modelSubjectId } from '../src/modules/ai/machine-photos/features.js';
import { modelLookupSwitch } from '../src/modules/ai/machine-photos/routes.js';

/** ADR 0380: a plate photo to the reader, a model's make and model words to the lookup, nothing else. Made-up data. */
const schema: AiOutputSchema<{ found: string[] }> = {
  name: 'found',
  description: 'Found.',
  jsonSchema: { type: 'object' },
  zod: z.object({ found: z.array(z.string()) }),
  example: { found: [] },
};

function recorder(reply: unknown) {
  const bodies: Record<string, unknown>[] = [];
  const fetchImpl = ((_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    return Promise.resolve(new Response(JSON.stringify(reply), { status: 200 }));
  }) as unknown as typeof fetch;
  const provider = createClaudeProvider({
    apiKey: 'fake-key-for-tests',
    model: 'test-model',
    maxOutputTokens: 1024,
    timeoutMs: 30_000,
    fetchImpl,
  });
  return { bodies, provider };
}

describe('the reader with a picture and with web search', () => {
  it('sends the picture before the words', async () => {
    const r = recorder({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: '{"found":[]}' }],
      usage: { input_tokens: 900, output_tokens: 20 },
    });
    await r.provider.complete({
      task: 'Read the plate.',
      input: { fields: ['make'] },
      outputSchema: schema,
      images: [{ mediaType: 'image/jpeg', data: 'AAAA' }],
    });
    const content = (r.bodies[0]!.messages as { content: { type: string }[] }[])[0]!.content;
    expect(content.map((b) => b.type)).toEqual(['image', 'text']);
    expect(r.bodies[0]).not.toHaveProperty('tools');
  });

  it('asks for at most N searches, reads the last text block, returns the pages searched and counts searches', async () => {
    const r = recorder({
      stop_reason: 'end_turn',
      content: [
        { type: 'text', text: 'Let me search.' },
        { type: 'server_tool_use', name: 'web_search', input: { query: 'ACME TL500' } },
        {
          type: 'web_search_tool_result',
          content: [
            {
              type: 'web_search_result',
              url: 'https://acme-machine.example/tl500',
              title: 'TL500',
            },
            {
              type: 'web_search_result',
              url: 'https://acme-machine.example/tl500',
              title: 'TL500',
            },
          ],
        },
        { type: 'text', text: '{"found":["swing"]}' },
      ],
      usage: {
        input_tokens: 9000,
        output_tokens: 300,
        server_tool_use: { web_search_requests: 2 },
      },
    });
    const result = await r.provider.complete({
      task: 'Look it up.',
      input: { make: 'ACME', model: 'TL500' },
      outputSchema: schema,
      webSearch: { maxUses: 5 },
    });
    expect(r.bodies[0]!.tools).toEqual([
      { type: 'web_search_20260318', name: 'web_search', max_uses: 5 },
    ]);
    expect(result.output).toEqual({ found: ['swing'] });
    expect(result.sources).toEqual(['https://acme-machine.example/tl500']);
    expect(result.usage.webSearches).toBe(2);
  });

  it('gives up on a paused turn, as a provider error to retry', async () => {
    const r = recorder({
      stop_reason: 'pause_turn',
      content: [],
      usage: { input_tokens: 1, output_tokens: 1 },
    });
    await expect(
      r.provider.complete({
        task: 't',
        input: {},
        outputSchema: schema,
        webSearch: { maxUses: 1 },
      }),
    ).rejects.toMatchObject({ code: 'provider_error' });
  });
});

describe('what a lookup costs and needs', () => {
  const config = {
    priceInputUsdPerMtok: 2,
    priceOutputUsdPerMtok: 10,
    maxOutputTokens: 1024,
  } as AiConfig;
  it('adds 1 cent a search to the tokens, and to the worst case before the call', () => {
    expect(costMicroUsd({ inputTokens: 1000, outputTokens: 100, webSearches: 3 }, config)).toBe(
      2000 + 1000 + 30_000,
    );
    expect(maxCallCostMicroUsd(100, config, 1000, { inputTokens: 900, searches: 5 })).toBe(
      2000 + 10_000 + 50_000,
    );
  });
  // ADR 0383: the lookup runs on the Bedrock key (Nova with Web Grounding), no Anthropic key.
  it('needs the Bedrock key and nothing else; without it the lookup is off, in words', () => {
    expect(aiLookupConfigFromEnv({})).toBeNull();
    expect(modelLookupSwitch({})).toEqual({
      available: false,
      reason: expect.stringContaining('off'),
    });
    const env = {
      AI_PROVIDER: 'bedrock',
      AWS_BEARER_TOKEN_BEDROCK: 'fake-key-for-tests',
      AI_LOOKUP: 'on',
    };
    const on = aiLookupConfigFromEnv(env);
    expect(on).toMatchObject({ apiKey: 'fake-key-for-tests', model: 'us.amazon.nova-2-lite-v1:0' });
    expect(modelLookupSwitch(env).available).toBe(true);
    expect(modelLookupSwitch({ ANTHROPIC_API_KEY: 'fake-key-for-tests' }).available).toBe(false);
  });
});

describe('the lookup’s words', () => {
  it('is one subject per model as the plant spells it', () => {
    expect(modelSubjectId('TL500')).toBe(modelSubjectId('TL500'));
    expect(modelSubjectId('TL500')).not.toBe(modelSubjectId('TL600'));
    expect(modelSubjectId('TL500')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
  it('sends the make and model only: never the machine code or its id', async () => {
    const row = {
      id: '00000000-0000-4000-8000-0000000000aa',
      code: 'VTL-07',
      make: 'ACME',
      model: 'TL500',
    };
    const tx = { query: async () => ({ rows: [row] }) } as never;
    const loaded = await modelLookupFeature.load(tx, 'tenant', modelSubjectId('TL500'));
    expect(loaded).not.toBe('stale');
    const sent = JSON.stringify(loaded === 'stale' ? null : loaded.input);
    expect(sent).toContain('"make":"ACME"');
    expect(sent).toContain('"model":"TL500"');
    expect(sent).not.toContain('VTL-07');
    expect(sent).not.toContain(row.id);
    expect(await modelLookupFeature.load(tx, 'tenant', modelSubjectId('OTHER'))).toBe('stale');
  });
});
