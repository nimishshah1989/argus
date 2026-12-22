import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { A, startFixture, type Fixture } from './plant-settings-fixture.js';

/** `POST /speech/english` (22 Dec): typed or corrected Gujarati and Hindi get the service's English. */
const sent: { url: string; body: unknown }[] = [];
let answer: Response | null = null;

let f: Fixture;
beforeAll(async () => {
  process.env.SARVAM_API_KEY = 'test-key';
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });
    return answer ?? new Response(JSON.stringify({ translated_text: ' Changed the bearing ' }));
  });
  f = await startFixture();
}, 180_000);
afterAll(async () => {
  vi.unstubAllGlobals();
  delete process.env.SARVAM_API_KEY;
  await f.stop();
});

const english = (body: unknown, token = f.tokens.operator!) =>
  f.call('POST', '/api/v1/speech/english', token, body);
const consent = (status: string) =>
  f.admin.query(
    `INSERT INTO setting (tenant_id, key, value) VALUES ($1, 'speech.consent', $2)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value`,
    [A, JSON.stringify({ status, signedOn: '2026-12-22', keepAudio: false })],
  );

describe('English for typed words', () => {
  it('needs the plant consent, like a voice note', async () => {
    expect((await english({ text: 'बेयरिंग चेंज की', lang: 'hi-IN' })).statusCode).toBe(503);
    expect(sent).toHaveLength(0);
  });

  it("answers the service's English and sends it only the words and the language", async () => {
    await consent('granted');
    const reply = await english({ text: 'बेयरिंग चेंज की', lang: 'hi-IN' });
    expect(reply.statusCode).toBe(200);
    expect(reply.json()).toEqual({ english: 'Changed the bearing' });
    expect(sent.at(-1)).toEqual({
      url: 'https://api.sarvam.ai/translate',
      body: {
        input: 'बेयरिंग चेंज की',
        source_language_code: 'hi-IN',
        target_language_code: 'en-IN',
        model: 'sarvam-translate:v1',
      },
    });
  });

  it('refuses English, an empty text and an unknown field; a failing service is 503', async () => {
    expect((await english({ text: 'spindle noise', lang: 'en-IN' })).statusCode).toBe(422);
    expect((await english({ text: '', lang: 'gu-IN' })).statusCode).toBe(422);
    expect((await english({ text: 'x', lang: 'gu-IN', extra: 1 })).statusCode).toBe(422);
    answer = new Response('{}', { status: 500 });
    expect((await english({ text: 'મશીન બંધ છે', lang: 'gu-IN' })).statusCode).toBe(503);
    answer = null;
  });
});
