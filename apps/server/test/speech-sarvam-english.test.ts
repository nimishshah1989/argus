import { describe, expect, it } from 'vitest';
import { createSarvamProvider } from '../src/modules/ai/speech/sarvam.js';

const AUDIO = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.from('voice')]);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Answers by address, in order, so the two legs of one note can run side by side. */
function fakeFetch(replies: Record<string, Response[]>) {
  const calls: { url: string; body: unknown }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    const next = replies[url]?.shift();
    if (!next) throw new Error(`no reply left for ${url}`);
    return next;
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const STT = 'https://api.sarvam.ai/speech-to-text';
const TEXT = 'https://api.sarvam.ai/translate';
const hindi = { audio: AUDIO, mime: 'audio/webm', lang: 'hi-IN' as const, keyTerms: [] };

describe('Sarvam English when the English leg fails (22 Dec, BD-0550)', () => {
  it('translates the words heard as text, so the English is never Hindi in English letters', async () => {
    const f = fakeFetch({
      [STT]: [json({ transcript: 'बेयरिंग चेंज की' }), json({}, 429)],
      [TEXT]: [json({ translated_text: ' Changed the bearing ' })],
    });
    const provider = createSarvamProvider({
      apiKey: 'k',
      timeoutMs: 1000,
      fetchImpl: f.impl,
      englishRetryMs: [0, 0],
    });
    expect(await provider.transcribe(hindi)).toEqual({
      heard: 'बेयरिंग चेंज की',
      english: 'Changed the bearing',
    });
    expect(f.calls.at(-1)).toEqual({
      url: TEXT,
      body: {
        input: 'बेयरिंग चेंज की',
        source_language_code: 'hi-IN',
        target_language_code: 'en-IN',
        model: 'sarvam-translate:v1',
      },
    });
  });

  it('asks once more when the text translation is also told to wait', async () => {
    const f = fakeFetch({
      [STT]: [json({ transcript: 'मशीन बंद है' }), json({}, 503)],
      [TEXT]: [json({}, 429), json({ translated_text: 'The machine is stopped' })],
    });
    const provider = createSarvamProvider({
      apiKey: 'k',
      timeoutMs: 1000,
      fetchImpl: f.impl,
      englishRetryMs: [0, 0],
    });
    expect((await provider.transcribe(hindi)).english).toBe('The machine is stopped');
  });

  it('says why when every way to English failed, and still returns what was heard', async () => {
    const f = fakeFetch({
      [STT]: [json({ transcript: 'मशीन बंद है' }), json({}, 429)],
      [TEXT]: [json({}, 429), json({}, 429)],
    });
    const provider = createSarvamProvider({
      apiKey: 'k',
      timeoutMs: 1000,
      fetchImpl: f.impl,
      englishRetryMs: [0, 0],
    });
    expect(await provider.transcribe(hindi)).toEqual({
      heard: 'मशीन बंद है',
      english: null,
      englishFailed: 'rate_limited',
    });
    expect(f.calls.filter((c) => c.url === TEXT)).toHaveLength(2);
  });
});
