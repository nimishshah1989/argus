import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { aiConfigFromEnv, pickProvider, type AiOutputSchema } from '../src/modules/ai/index.js';
import { bedrockInvokeUrl, createBedrockProvider } from '../src/modules/ai/bedrock.js';
import { groundManualAnswer, replyLanguage } from '../src/modules/ai/manuals/features.js';
import { isHeading, passagesOf, quoteIn, searchWords } from '../src/modules/ai/manuals/passages.js';

/** The pure rules of machine manuals (ADR 0165): passages, search words, the quote check, and Bedrock in India. */

describe('passages of a manual', () => {
  it('keeps the page, carries the heading over pages, and skips pages without text', () => {
    const { passages, textPages } = passagesOf([
      '4.2 Spindle lubrication\nCheck the spindle oil level at the start of every shift.\nTop up with ISO VG 32 only.',
      '   ',
      'Fill to the upper mark on the sight glass and wipe any spilled oil from the guard.',
      'ALARM LIST\nSV0401 servo alarm. Switch off the main power and lock out before opening the cabinet.',
    ]);
    expect(textPages).toBe(3);
    expect(passages.map((p) => [p.page, p.section])).toEqual([
      [1, '4.2 Spindle lubrication'],
      [3, '4.2 Spindle lubrication'],
      [4, 'ALARM LIST'],
    ]);
    expect(passages.map((p) => p.seq)).toEqual([0, 1, 2]);
  });

  it('cuts a long page into passages under the limit, at word boundaries', () => {
    const page = Array.from({ length: 1500 }, (_, i) => `word${i}`).join(' ');
    const { passages } = passagesOf([page]);
    expect(passages.length).toBeGreaterThan(1);
    for (const p of passages) {
      expect(p.body.length).toBeLessThanOrEqual(3600);
      expect(p.page).toBe(1);
    }
    expect(passages.map((p) => p.body).join(' ')).toBe(page);
  });

  it('reads numbered and capital lines as headings, not sentences', () => {
    expect(isHeading('4.2 Spindle lubrication')).toBe(true);
    expect(isHeading('SAFETY INSTRUCTIONS')).toBe(true);
    expect(isHeading('Check the oil level every shift.')).toBe(false);
    expect(isHeading('12')).toBe(false);
  });
});

describe('search words', () => {
  it('keeps codes whole, drops filler and repeats, and takes nothing from another script', () => {
    expect(searchWords('What does alarm SV0401 mean on the X axis? alarm')).toEqual([
      'alarm',
      'sv0401',
      'mean',
      'axis',
    ]);
    expect(searchWords('સ્પિન્ડલ ગરમ થાય છે')).toEqual([]);
    expect(searchWords('spindle kyun garam hai')).toEqual(['spindle', 'garam']);
  });
});

describe('the quote check', () => {
  const body = 'Switch off the main power and lock out the machine before opening the cabinet.';
  it('finds a quote word for word, whatever its spacing, case and punctuation', () => {
    expect(quoteIn('switch off the MAIN power,  and lock out', body)).toBe(true);
  });
  it('refuses a changed word, a quote of one word, and a quote from elsewhere', () => {
    expect(quoteIn('switch off the auxiliary power', body)).toBe(false);
    expect(quoteIn('cabinet', body)).toBe(false);
    expect(quoteIn('torque the bolts to 40 Nm', body)).toBe(false);
  });
});

describe('grounding an answer', () => {
  const doc = '00000000-0000-4000-8000-000000000001';
  const facts = {
    passages: {
      P1: {
        documentId: doc,
        title: 'Manual',
        page: 7,
        body: 'Check the spindle oil level at the start of every shift.',
      },
      P2: {
        documentId: doc,
        title: 'Manual',
        page: 9,
        body: 'Lock out the main switch before you open the spindle cover.',
      },
    },
    closest: [{ documentId: doc, title: 'Manual', page: 7 }],
  };

  it('keeps a point whose quote is in its passage, with the page from our rows, and drops the rest', () => {
    const g = groundManualAnswer(
      {
        found: true,
        safety: [
          { key: 'P2', text: 'Lock out first.', quote: 'Lock out the main switch before you open' },
        ],
        steps: [
          { key: 'P1', text: 'Check the oil level.', quote: 'check the spindle oil level' },
          { key: 'P1', text: 'Torque to 40 Nm.', quote: 'torque the spindle to 40 Nm' },
          { key: 'P9', text: 'Invented.', quote: 'at the start of every shift' },
        ],
      },
      facts,
    );
    const out = g.output as unknown as {
      found: boolean;
      steps: { page: number }[];
      safety: { page: number }[];
    };
    expect(g.dropped).toBe(2);
    expect(out.found).toBe(true);
    expect(out.steps.map((s) => s.page)).toEqual([7]);
    expect(out.safety.map((s) => s.page)).toEqual([9]);
  });

  it('is "not in the manual" when no step survives, and keeps the closest pages', () => {
    const g = groundManualAnswer(
      {
        found: true,
        safety: [],
        steps: [{ key: 'P1', text: 'x', quote: 'replace the belt every month' }],
      },
      facts,
    );
    expect(g.output).toMatchObject({ found: false, steps: [], closest: facts.closest });
  });

  it('cuts a quote the model repeated inside the text of a step', () => {
    const g = groundManualAnswer(
      {
        found: true,
        safety: [],
        steps: [
          {
            key: 'P1',
            text: 'Shift ke shuru mein oil level check karein, quote: Check the spindle oil level',
            quote: 'Check the spindle oil level',
          },
        ],
      },
      facts,
    );
    const out = g.output as unknown as { steps: { text: string }[] };
    expect(out.steps.map((s) => s.text)).toEqual(['Shift ke shuru mein oil level check karein']);
  });
});

describe('the language of the answer', () => {
  it('answers in the script and language of the question', () => {
    expect(replyLanguage('spindle makes noise, what to check?')).toBe('English');
    expect(replyLanguage('स्पिंडल से आवाज़ आ रही है')).toMatch(/^Hindi, in Devanagari/);
    expect(replyLanguage('સ્પિન્ડલ અવાજ કરે છે')).toMatch(/^Gujarati, in Gujarati/);
    expect(replyLanguage('spindle se awaaz aa rahi hai, kya check karun?')).toMatch(/^Hinglish/);
    expect(replyLanguage('spindle avaaj kare che, shu check karvu?')).toMatch(/^Gujarati words/);
  });
});

describe('Claude through Bedrock in India', () => {
  const outputSchema: AiOutputSchema<{ answer: string }> = {
    name: 'record_answer',
    description: 'Record the answer.',
    jsonSchema: { type: 'object', properties: { answer: { type: 'string' } } },
    zod: z.object({ answer: z.string() }),
    example: { answer: 'example' },
  };

  it('calls InvokeModel in the region with the Bedrock key, and names no model in the body', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = ((url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Promise.resolve(
        new Response(
          JSON.stringify({
            stop_reason: 'end_turn',
            content: [{ type: 'text', text: '{"answer":"ok"}' }],
            usage: { input_tokens: 5, output_tokens: 2 },
          }),
          { status: 200 },
        ),
      );
    }) as unknown as typeof fetch;
    const provider = createBedrockProvider({
      apiKey: 'bedrock-test-key',
      region: 'ap-south-1',
      model: 'in.anthropic.claude-sonnet-5',
      maxOutputTokens: 512,
      timeoutMs: 1000,
      fetchImpl,
    });
    const result = await provider.complete({ task: 'Task.', input: { q: 'x' }, outputSchema });
    expect(result.output).toEqual({ answer: 'ok' });
    expect(calls[0]!.url).toBe(
      'https://bedrock-runtime.ap-south-1.amazonaws.com/model/in.anthropic.claude-sonnet-5/invoke',
    );
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.authorization).toBe('Bearer bedrock-test-key');
    expect(headers['x-api-key']).toBeUndefined();
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.anthropic_version).toBe('bedrock-2023-05-31');
    expect(body.model).toBeUndefined();
    expect(body.output_config.format.type).toBe('json_schema');
  });

  it('refuses a region or model id that would change the address', () => {
    expect(() => bedrockInvokeUrl('ap-south-1/../x', 'm.model')).toThrow(/region/);
    expect(() => bedrockInvokeUrl('ap-south-1', 'model/../../x')).toThrow(/model/);
  });

  it('is chosen by AI_PROVIDER=bedrock, defaults to Sonnet 5 in India, and needs its prices set', () => {
    expect(() =>
      aiConfigFromEnv({ AI_PROVIDER: 'bedrock', AWS_BEARER_TOKEN_BEDROCK: 'k' }),
    ).toThrow(/AI_PRICE_INPUT_USD_PER_MTOK/);
    const config = aiConfigFromEnv({
      AI_PROVIDER: 'bedrock',
      AWS_BEARER_TOKEN_BEDROCK: 'k',
      AI_PRICE_INPUT_USD_PER_MTOK: '3',
      AI_PRICE_OUTPUT_USD_PER_MTOK: '15',
    });
    expect(config).toMatchObject({
      provider: 'bedrock',
      bedrockRegion: 'ap-south-1',
      model: 'in.anthropic.claude-sonnet-5',
      apiKey: 'k',
    });
    expect(pickProvider(config)?.modelRef).toBe('in.anthropic.claude-sonnet-5');
    expect(aiConfigFromEnv({ AI_PROVIDER: 'bedrock', ANTHROPIC_API_KEY: 'a' }).apiKey).toBeNull();
    expect(() => aiConfigFromEnv({ AI_PROVIDER: 'openai' })).toThrow(/AI_PROVIDER/);
    expect(aiConfigFromEnv({ ANTHROPIC_API_KEY: 'a' }).provider).toBeUndefined();
  });
});
