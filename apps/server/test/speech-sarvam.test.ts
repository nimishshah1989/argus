import { describe, expect, it } from 'vitest';
import { SpeechProviderError } from '../src/modules/ai/speech/provider.js';
import { createSarvamProvider } from '../src/modules/ai/speech/sarvam.js';

const AUDIO = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.from('voice')]);

function fakeFetch(replies: (Response | Error)[]) {
  const calls: { url: string; key: string | null; form: FormData }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({
      url,
      key: new Headers(init.headers).get('api-subscription-key'),
      form: init.body as FormData,
    });
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return next ?? new Response(JSON.stringify({ transcript: '' }));
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const request = (lang: 'gu-IN' | 'hi-IN' | 'en-IN', keyTerms: string[] = []) => ({
  audio: AUDIO,
  mime: 'audio/webm',
  lang,
  keyTerms,
});

describe('Sarvam speech provider', () => {
  it('asks once for the words as spoken and once for English, with the key, the language and the hints', async () => {
    const f = fakeFetch([
      json({ transcript: ' કૂલન્ટ લીકેજ છે ' }),
      json({ transcript: 'Coolant is leaking' }),
    ]);
    const provider = createSarvamProvider({ apiKey: 'k', timeoutMs: 1000, fetchImpl: f.impl });
    const long = 'x'.repeat(65);
    const terms = [...Array.from({ length: 55 }, (_, i) => `term${i}`), long];
    const result = await provider.transcribe(request('gu-IN', terms));
    expect(result).toEqual({ heard: 'કૂલન્ટ લીકેજ છે', english: 'Coolant is leaking' });
    expect(provider.ref).toBe('sarvam/saaras:v4');
    expect(f.calls.map((c) => c.url)).toEqual(
      Array(2).fill('https://api.sarvam.ai/speech-to-text'),
    );
    expect(f.calls.map((c) => c.key)).toEqual(['k', 'k']);
    expect(f.calls.map((c) => c.form.get('mode')).sort()).toEqual(['transcribe', 'translate']);
    const form = f.calls[0]!.form;
    expect(form.get('model')).toBe('saaras:v4');
    expect(form.get('language_code')).toBe('gu-IN');
    expect((form.get('file') as File).name).toBe('note.webm');
    const sent = JSON.parse(form.get('keyterms') as string) as string[];
    expect(sent).toHaveLength(50);
    expect(sent).not.toContain(long);
  });

  it('English speech is read once, and no hints means no hints field', async () => {
    const f = fakeFetch([json({ transcript: 'spindle noise' })]);
    const provider = createSarvamProvider({ apiKey: 'k', timeoutMs: 1000, fetchImpl: f.impl });
    expect(await provider.transcribe(request('en-IN'))).toEqual({
      heard: 'spindle noise',
      english: null,
    });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]!.form.has('keyterms')).toBe(false);
  });

  it('a failed English call still returns what was heard', async () => {
    const f = fakeFetch([json({ transcript: 'मशीन बंद है' }), json({}, 500)]);
    const provider = createSarvamProvider({ apiKey: 'k', timeoutMs: 1000, fetchImpl: f.impl });
    expect(await provider.transcribe(request('hi-IN'))).toEqual({
      heard: 'मशीन बंद है',
      english: null,
      englishFailed: 'provider_error',
    });
  });

  it.each([
    [429, 'rate_limited'],
    [403, 'provider_rejected'],
    [400, 'provider_rejected'],
    [503, 'provider_error'],
  ])('status %i is %s', async (status, code) => {
    const f = fakeFetch([json({}, status), json({}, status)]);
    const provider = createSarvamProvider({ apiKey: 'k', timeoutMs: 1000, fetchImpl: f.impl });
    await expect(provider.transcribe(request('gu-IN'))).rejects.toMatchObject({ code });
  });

  it('a network failure or a reply without text is a provider error that names no key', async () => {
    const down = fakeFetch([new Error('socket k'), new Error('socket k')]);
    const a = createSarvamProvider({ apiKey: 'k', timeoutMs: 1000, fetchImpl: down.impl });
    const failure = await a.transcribe(request('gu-IN')).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(SpeechProviderError);
    expect(String((failure as Error).message)).toBe('provider_error: network');
    const odd = fakeFetch([json({ text: 'x' }), json({ text: 'x' })]);
    const b = createSarvamProvider({ apiKey: 'k', timeoutMs: 1000, fetchImpl: odd.impl });
    await expect(b.transcribe(request('gu-IN'))).rejects.toMatchObject({ code: 'provider_error' });
  });
});
