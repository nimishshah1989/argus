import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { aiLookupConfigFromEnv, aiPlateConfigFromEnv } from '../src/modules/ai/config.js';
import {
  citedUrls,
  converseUrl,
  createConverseProvider,
  jsonFrom,
} from '../src/modules/ai/converse.js';
import { costMicroUsd } from '../src/modules/ai/limits.js';
import {
  backs,
  checkOnPages,
  htmlText,
  isPrivateAddress,
  openable,
  pageText,
  type Fetched,
  type PageFetch,
} from '../src/modules/ai/machine-photos/page-check.js';
import {
  LOOKUP_PROMPT_VERSION,
  PLATE_PROMPT_VERSION,
  PLATE_TASK,
} from '../src/modules/ai/machine-photos/features.js';
import { createRedactor } from '../src/modules/identity/redact.js';
import { PLATE_FIELDS } from '@uptimo/shared/machine-plate';

/** ADR 0383: Qwen3-VL in Mumbai reads plates, Nova with Web Grounding looks models up, every value checked on its page. */
const BEDROCK = { AI_PROVIDER: 'bedrock', AWS_BEARER_TOKEN_BEDROCK: 'fake-key-for-tests' };
/** The lookup is on only when the server says so: the org's region rule blocks it today (ADR 0383). */
const LOOKUP = { ...BEDROCK, AI_LOOKUP: 'on' };

describe('which models read and look up', () => {
  it('reads plates on Qwen3-VL in Mumbai and looks up on Nova in the US, on the Bedrock key alone', () => {
    expect(aiPlateConfigFromEnv(BEDROCK)).toMatchObject({
      model: 'qwen.qwen3-vl-235b-a22b',
      bedrockRegion: 'ap-south-1',
      priceInputUsdPerMtok: 0.62,
      priceOutputUsdPerMtok: 3.13,
    });
    expect(aiLookupConfigFromEnv(LOOKUP)).toMatchObject({
      model: 'us.amazon.nova-2-lite-v1:0',
      bedrockRegion: 'us-east-1',
      searchMicroUsd: 12_000,
    });
  });
  it('looks nothing up until the server switches the lookup on', () => {
    expect(aiLookupConfigFromEnv(BEDROCK)).toBeNull();
  });
  it('is off without Bedrock: an Anthropic key alone reads and looks up nothing', () => {
    expect(aiPlateConfigFromEnv({ ANTHROPIC_API_KEY: 'fake-key-for-tests' })).toBeNull();
    expect(
      aiLookupConfigFromEnv({ ANTHROPIC_API_KEY: 'fake-key-for-tests', AI_LOOKUP: 'on' }),
    ).toBeNull();
  });
  it('bills a grounded lookup at 12 USD per 1,000 on top of its tokens', () => {
    const config = aiLookupConfigFromEnv(LOOKUP)!;
    expect(costMicroUsd({ inputTokens: 1000, outputTokens: 100, webSearches: 1 }, config)).toBe(
      1000 + 500 + 12_000,
    );
  });
});

const schema = z.object({ found: z.array(z.string()) });
const outputSchema = {
  name: 'x',
  description: 'x',
  jsonSchema: { type: 'object' },
  zod: schema,
  example: { found: [] },
};

describe('the Converse call', () => {
  it('goes to the model’s converse address with the key, the photo first, and the grounding tool when asked', async () => {
    const sent: { url: string; body: Record<string, unknown>; auth: string }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      sent.push({
        url,
        body: JSON.parse(String(init.body)) as Record<string, unknown>,
        auth: (init.headers as Record<string, string>).authorization!,
      });
      return new Response(
        JSON.stringify({
          stopReason: 'end_turn',
          output: {
            message: {
              content: [
                { text: 'Here it is: ```json\n{"found": ["a"]}\n```' },
                {
                  citationsContent: {
                    citations: [{ location: { web: { url: 'https://maker.example/tl500' } } }],
                  },
                },
              ],
            },
          },
          usage: { inputTokens: 10, outputTokens: 5 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const provider = createConverseProvider({
      apiKey: 'fake-key-for-tests',
      region: 'us-east-1',
      model: 'us.amazon.nova-2-lite-v1:0',
      maxOutputTokens: 100,
      timeoutMs: 1000,
      fetchImpl,
    });
    const result = await provider.complete({
      task: 'Look it up.',
      input: { make: 'ACME', model: 'TL500' },
      images: [{ mediaType: 'image/jpeg', data: 'AAAA' }],
      webSearch: { maxUses: 5 },
      outputSchema,
    });
    expect(sent[0]!.url).toBe(
      'https://bedrock-runtime.us-east-1.amazonaws.com/model/us.amazon.nova-2-lite-v1%3A0/converse',
    );
    expect(sent[0]!.auth).toBe('Bearer fake-key-for-tests');
    expect(sent[0]!.body.toolConfig).toEqual({
      tools: [{ systemTool: { name: 'nova_grounding' } }],
    });
    const content = (sent[0]!.body.messages as { content: unknown[] }[])[0]!.content;
    expect(content[0]).toEqual({ image: { format: 'jpeg', source: { bytes: 'AAAA' } } });
    expect(result.output).toEqual({ found: ['a'] });
    expect(result.sources).toEqual(['https://maker.example/tl500']);
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 5, webSearches: 1 });
  });
  it('reads citations in either shape and refuses text that is not the JSON asked for', () => {
    const reply = {
      output: {
        message: {
          content: [
            {
              text: 'no json here',
              citationsContent: [{ location: { web: { url: 'https://a.example/' } } }],
            },
          ],
        },
      },
    };
    expect(citedUrls(reply)).toEqual(['https://a.example/']);
    expect(jsonFrom(reply, schema)).toBeNull();
    expect(converseUrl('ap-south-1', 'qwen.qwen3-vl-235b-a22b')).toBe(
      'https://bedrock-runtime.ap-south-1.amazonaws.com/model/qwen.qwen3-vl-235b-a22b/converse',
    );
  });
});

const PAGE = htmlText(`<html><head><script>var x = "800 kW";</script></head><body>
  <h1>ACME TL-500 vertical turning lathe</h1>
  <table><tr><td>Swing diameter</td><td>1,250 mm</td></tr>
  <tr><td>Spindle motor</td><td>37 kW</td></tr>
  <tr><td>Weight</td><td>18 500 kg</td></tr><tr><td>Spindle nose</td><td>A2-11</td></tr></table>
  <p>Call us on 800 2000.</p></body></html>`);

describe('a value is kept only when its own page backs it', () => {
  it('needs the model named and the figure beside its unit', () => {
    expect(backs(PAGE, 'TL500', 'swingDiameter', 1250)).toBe(true);
    expect(backs(PAGE, 'TL500', 'spindlePower', 37)).toBe(true);
    expect(backs(PAGE, 'TL500', 'machineWeight', 18500)).toBe(true);
    expect(backs(PAGE, 'TL500', 'spindleTaper', 'A2-11')).toBe(true);
  });
  it('drops a figure printed elsewhere, inside a script, or without its unit', () => {
    expect(backs(PAGE, 'TL500', 'spindlePower', 800)).toBe(false);
    expect(backs(PAGE, 'TL500', 'spindleSpeed', 2000)).toBe(false);
    expect(backs(PAGE, 'TL500', 'swingDiameter', 125)).toBe(false);
  });
  it('drops every value of a page about another model, or a model too short to prove anything', () => {
    expect(backs(PAGE, 'TL600', 'swingDiameter', 1250)).toBe(false);
    expect(backs(PAGE, 'TL', 'swingDiameter', 1250)).toBe(false);
  });
});

const page = (
  status: number,
  type: string,
  body = '',
  location: string | null = null,
): Fetched => ({
  status,
  type,
  location,
  body: Buffer.from(body),
});

describe('the server opens only public HTTPS pages', () => {
  it('refuses plain HTTP, another port, a bare address and a login in the address', () => {
    expect(openable('http://maker.example/')).toBeNull();
    expect(openable('https://maker.example:8443/')).toBeNull();
    expect(openable('https://169.254.169.254/latest/meta-data/')).toBeNull();
    expect(openable('https://[::1]/')).toBeNull();
    expect(openable('https://user:pw@maker.example/')).toBeNull();
    expect(openable('https://maker.example/tl500')?.hostname).toBe('maker.example');
  });
  it('knows the private, loopback and metadata addresses', () => {
    for (const address of [
      '10.1.2.3',
      '127.0.0.1',
      '169.254.169.254',
      '172.20.0.1',
      '192.168.1.1',
      '::1',
      'fd00::1',
    ])
      expect(isPrivateAddress(address)).toBe(true);
    expect(isPrivateAddress('93.184.216.34')).toBe(false);
  });
  it('follows a redirect only to another openable page, and reads only HTML, text or a PDF', async () => {
    const toHttp: PageFetch = async () => page(301, 'text/html', '', 'http://maker.example/');
    expect(await pageText('https://maker.example/a', toHttp)).toBeNull();
    const hops: string[] = [];
    const moved: PageFetch = async (url) => {
      hops.push(url.pathname);
      return url.pathname === '/a'
        ? page(302, 'text/html', '', '/b')
        : page(200, 'text/html; charset=utf-8', '<p>ACME TL500 37 kW</p>');
    };
    expect(await pageText('https://maker.example/a', moved)).toBe('ACME TL500 37 kW');
    expect(hops).toEqual(['/a', '/b']);
    expect(
      await pageText('https://maker.example/a', async () => page(404, 'text/html')),
    ).toBeNull();
    expect(
      await pageText('https://maker.example/a', async () => page(200, 'image/png', 'x')),
    ).toBeNull();
    expect(
      await pageText('https://maker.example/a', async () =>
        page(200, 'application/pdf', 'not a pdf'),
      ),
    ).toBeNull();
  });
  it('opens each cited page once and keeps only what it backs', async () => {
    let opened = 0;
    const fetchPage: PageFetch = async () => {
      opened += 1;
      return page(200, 'text/html', '<p>ACME TL500: swing 1250 mm, spindle 37 kW</p>');
    };
    const found = [
      { key: 'swingDiameter' as const, value: 1250, url: 'https://maker.example/tl500' },
      { key: 'spindlePower' as const, value: 45, url: 'https://maker.example/tl500' },
    ];
    const { kept, dropped } = await checkOnPages(found, 'TL500', fetchPage);
    expect(kept.map((f) => f.key)).toEqual(['swingDiameter']);
    expect(dropped).toBe(1);
    expect(opened).toBe(1);
  });
  it('keeps the first value per spec its page backs, and tries the next one when a page does not (ADR 0384)', async () => {
    const opened: string[] = [];
    const fetchPage: PageFetch = async (url) => {
      opened.push(url.hostname);
      return url.hostname === 'maker.example'
        ? page(200, 'text/html', '<p>ACME TL500: swing 1250 mm</p>')
        : page(200, 'text/html', '<p>ACME TL500 lathe: spindle 37 kW, swing 1200 mm</p>');
    };
    const found = [
      { key: 'spindlePower' as const, value: 37, url: 'https://maker.example/tl500' },
      { key: 'spindlePower' as const, value: 37, url: 'https://dealer.example/tl500' },
      { key: 'swingDiameter' as const, value: 1250, url: 'https://maker.example/tl500' },
      { key: 'swingDiameter' as const, value: 1200, url: 'https://dealer.example/tl500' },
    ];
    const { kept, dropped } = await checkOnPages(found, 'TL500', fetchPage);
    expect(kept.map((f) => [f.key, f.value, new URL(f.url).hostname])).toEqual([
      ['spindlePower', 37, 'dealer.example'],
      ['swingDiameter', 1250, 'maker.example'],
    ]);
    expect(dropped).toBe(2);
    expect(opened).toEqual(['maker.example', 'dealer.example']);
  });
});

describe('the plate request passes the redaction scan', () => {
  it('names no common login word in its fixed words (ADR 0384: the demo floor login "floor" stopped it)', () => {
    const redactor = createRedactor({
      names: [],
      shortNames: [],
      phones: [],
      usernames: ['floor', 'board', 'desk', 'plant', 'operator', 'admin'],
      tenantName: 'Demo Works',
      firstNames: [],
    });
    expect(redactor.leaks(PLATE_TASK + '\n' + JSON.stringify({ fields: [...PLATE_FIELDS] }))).toBe(
      false,
    );
    expect(PLATE_PROMPT_VERSION).toBe('plate.3');
    expect(LOOKUP_PROMPT_VERSION).toBe('lookup.3');
  });
});

describe('a page that names sister models (ADR 0384 item 6)', () => {
  it('keeps a figure only when the nearest model before it is the exact one', () => {
    const own =
      'Haas VF-2 vertical mill. Spindle 8,100 rpm. Travel X 762 mm. Compare with the VF-2SS: 12,000 rpm.';
    expect(backs(own, 'VF-2', 'spindleSpeed', 8100)).toBe(true);
    expect(backs(own, 'VF-2', 'spindleSpeed', 12000)).toBe(false);
    expect(backs(own, 'VF-2', 'xTravel', 762)).toBe(true);
  });
  it('gives blank for a table that lists the models side by side', () => {
    const table =
      'Model VF-2 VF-3 VF-4 X travel 762 mm 1016 mm 1270 mm Spindle 8100 rpm 8100 rpm 8100 rpm';
    expect(backs(table, 'VF-2', 'xTravel', 762)).toBe(false);
    expect(backs(table, 'VF-3', 'xTravel', 1016)).toBe(false);
  });
  it('reads the exact model in other spellings and never inside a longer name', () => {
    const page = 'NLX 2500SY: chuck 10 in. NLX2500: max turning length 705 mm.';
    expect(backs(page, 'NLX 2500', 'turningLength', 705)).toBe(true);
    expect(
      backs(
        'NLX 2500SY: max turning length 705 mm. Also sold as NLX 2500.',
        'NLX 2500',
        'turningLength',
        705,
      ),
    ).toBe(false);
  });
  it('keeps the plain rule when the page names no sister', () => {
    expect(backs('Haas VF-2 with VFD drive: travel 762 mm', 'VF-2', 'xTravel', 762)).toBe(true);
  });
});
