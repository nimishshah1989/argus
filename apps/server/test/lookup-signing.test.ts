import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { aiLookupConfigFromEnv } from '../src/modules/ai/config.js';
import { createConverseProvider } from '../src/modules/ai/converse.js';
import { signV4 } from '../src/modules/ai/sigv4.js';

/**
 * ADR 0383: the organisation's region rule denies Bedrock keys in the US but allows signed calls, so the lookup signs
 * with its own access key. Nimish, 30 Dec 05:31Z: "get all of this live, do whatever is required".
 */
describe('AWS Signature Version 4', () => {
  it('matches AWS’s published test vector (get-vanilla)', () => {
    const headers = signV4({
      method: 'GET',
      url: 'https://example.amazonaws.com/',
      headers: {},
      body: '',
      region: 'us-east-1',
      service: 'service',
      credentials: {
        accessKeyId: 'AKIDEXAMPLE',
        secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
      },
      now: new Date('2015-08-30T12:36:00Z'),
    });
    expect(headers).toEqual({
      'x-amz-date': '20150830T123600Z',
      authorization:
        'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31',
    });
  });
});

describe('the lookup’s own access key', () => {
  const env = {
    AI_LOOKUP: 'on',
    AWS_LOOKUP_ACCESS_KEY_ID: 'AKIDFAKEFORTESTS',
    AWS_LOOKUP_SECRET_ACCESS_KEY: 'fake-secret-for-tests',
  };
  it('turns the lookup on by itself, signing in place of the Bedrock key', () => {
    expect(aiLookupConfigFromEnv(env)).toMatchObject({
      model: 'us.amazon.nova-2-lite-v1:0',
      bedrockRegion: 'us-east-1',
      signing: { accessKeyId: 'AKIDFAKEFORTESTS', secretAccessKey: 'fake-secret-for-tests' },
    });
    expect(aiLookupConfigFromEnv({ ...env, AI_LOOKUP: '' })).toBeNull();
    expect(aiLookupConfigFromEnv({ ...env, AWS_LOOKUP_SECRET_ACCESS_KEY: '' })).toBeNull();
  });
  it('sends a signature for Bedrock in the lookup’s region, and never a bearer token', async () => {
    let auth = '';
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      auth = (init.headers as Record<string, string>).authorization!;
      return new Response(
        JSON.stringify({
          output: { message: { content: [{ text: '{"found": []}' }] } },
          usage: { inputTokens: 1, outputTokens: 1 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const provider = createConverseProvider({
      apiKey: 'AKIDFAKEFORTESTS',
      signing: { accessKeyId: 'AKIDFAKEFORTESTS', secretAccessKey: 'fake-secret-for-tests' },
      region: 'us-east-1',
      model: 'us.amazon.nova-2-lite-v1:0',
      maxOutputTokens: 10,
      timeoutMs: 1000,
      fetchImpl,
    });
    const schema = z.object({ found: z.array(z.string()) });
    await provider.complete({
      task: 'x',
      input: {},
      outputSchema: {
        name: 'x',
        description: 'x',
        jsonSchema: {},
        zod: schema,
        example: { found: [] },
      },
    });
    expect(auth).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIDFAKEFORTESTS\/\d{8}\/us-east-1\/bedrock\/aws4_request, SignedHeaders=content-type;host;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
  });
});
