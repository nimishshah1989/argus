import {
  SpeechProviderError,
  type SpeechErrorCode,
  type SpeechProvider,
  type SpeechRequest,
  type SpeechResult,
} from './provider.js';

export interface SarvamOptions {
  apiKey: string;
  timeoutMs: number;
  /** Default globalThis.fetch; tests inject. */
  fetchImpl?: typeof fetch;
}

// Verified 14 Dec 2026 against docs.sarvam.ai (speech-to-text, transcribe): multipart `file`, `model`, `mode`,
// `language_code`, and `keyterms` as one JSON array of at most 50 terms of at most 64 characters (saaras:v4 only).
const URL = 'https://api.sarvam.ai/speech-to-text';
const MODEL = 'saaras:v4';
// Verified 22 Dec 2026 against docs.sarvam.ai (text, translate): JSON `input` (at most 2000 characters for
// sarvam-translate:v1), `source_language_code`, `target_language_code`, `model`; the reply's `translated_text`.
const TRANSLATE_URL = 'https://api.sarvam.ai/translate';
const TRANSLATE_MODEL = 'sarvam-translate:v1';
const TRANSLATE_MAX_CHARS = 2000;
/** Pauses before the English is asked for again: the plant's plan answers 429 when two notes overlap. */
const ENGLISH_RETRY_MS = [600, 1500] as const;
const MAX_TERMS = 50;
const MAX_TERM_CHARS = 64;

const EXT: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/wav': 'wav',
};

function form(request: SpeechRequest, mode: 'transcribe' | 'translate'): FormData {
  const body = new FormData();
  const name = `note.${EXT[request.mime] ?? 'webm'}`;
  body.append('file', new Blob([new Uint8Array(request.audio)], { type: request.mime }), name);
  body.append('model', MODEL);
  body.append('mode', mode);
  body.append('language_code', request.lang);
  const terms = request.keyTerms.filter((t) => t.length <= MAX_TERM_CHARS).slice(0, MAX_TERMS);
  if (terms.length > 0) body.append('keyterms', JSON.stringify(terms));
  return body;
}

function errorOf(status: number): SpeechProviderError {
  if (status === 429) return new SpeechProviderError('rate_limited');
  if (status === 400 || status === 403)
    return new SpeechProviderError('provider_rejected', `${status}`);
  return new SpeechProviderError('provider_error', `${status}`);
}

async function call(
  options: SarvamOptions,
  request: SpeechRequest,
  mode: 'transcribe' | 'translate',
): Promise<string> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(URL, {
      method: 'POST',
      headers: { 'api-subscription-key': options.apiKey },
      body: form(request, mode),
      signal: AbortSignal.timeout(options.timeoutMs),
    });
  } catch {
    // The cause can carry the request; the code alone is enough.
    throw new SpeechProviderError('provider_error', 'network');
  }
  if (!response.ok) throw errorOf(response.status);
  const reply = (await response.json().catch(() => null)) as { transcript?: unknown } | null;
  if (typeof reply?.transcript !== 'string')
    throw new SpeechProviderError('provider_error', 'reply');
  return reply.transcript.trim();
}

async function translateText(options: SarvamOptions, text: string, lang: string): Promise<string> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(TRANSLATE_URL, {
      method: 'POST',
      headers: { 'api-subscription-key': options.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        input: text.slice(0, TRANSLATE_MAX_CHARS),
        source_language_code: lang,
        target_language_code: 'en-IN',
        model: TRANSLATE_MODEL,
      }),
      signal: AbortSignal.timeout(options.timeoutMs),
    });
  } catch {
    throw new SpeechProviderError('provider_error', 'network');
  }
  if (!response.ok) throw errorOf(response.status);
  const reply = (await response.json().catch(() => null)) as { translated_text?: unknown } | null;
  if (typeof reply?.translated_text !== 'string')
    throw new SpeechProviderError('provider_error', 'reply');
  return reply.translated_text.trim();
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The English for a note whose English leg failed: the words heard, translated as text. Without it the phone made
 * the English from its word list, which only spells Hindi in English letters (22 Dec, BD-0550 on the demo; on
 * 22 Dec about 1 in 16 English legs came back 429 when notes were read back to back).
 */
async function englishOfHeard(
  options: SarvamOptions,
  heard: string,
  lang: string,
  waits: readonly number[],
): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    await pause(waits[attempt] ?? 0);
    try {
      return await translateText(options, heard, lang);
    } catch (error) {
      const again = error instanceof SpeechProviderError && error.code === 'rate_limited';
      if (!again || attempt + 1 >= waits.length) throw error;
    }
  }
}

/**
 * Sarvam speech-to-text (ADR 0105). One call reads the note in the language spoken; for Gujarati and Hindi a second
 * call asks for English. When that call fails, the words heard are translated as text instead. Only when both fail
 * does the rule path make the English, and the result says why so the caller can log it.
 */
export function createSarvamProvider(
  options: SarvamOptions & { englishRetryMs?: readonly number[] },
): SpeechProvider {
  const waits = options.englishRetryMs ?? ENGLISH_RETRY_MS;
  return {
    ref: `sarvam/${MODEL}`,
    async transcribe(request): Promise<SpeechResult> {
      const wantsEnglish = request.lang !== 'en-IN';
      let englishFailed: SpeechErrorCode | undefined;
      const [heard, english] = await Promise.all([
        call(options, request, 'transcribe'),
        wantsEnglish
          ? call(options, request, 'translate').catch((error: unknown) => {
              englishFailed = error instanceof SpeechProviderError ? error.code : 'provider_error';
              return null;
            })
          : null,
      ]);
      if (englishFailed && heard !== '') {
        const again = await englishOfHeard(options, heard, request.lang, waits).catch(() => null);
        if (again) return { heard, english: again };
      }
      const result: SpeechResult = { heard, english: english === '' ? null : english };
      return englishFailed ? { ...result, englishFailed } : result;
    },
    // Typed words: nothing to wait for first, one more try after a 429.
    english: (text, lang) => englishOfHeard(options, text, lang, [0, waits[1] ?? 0]),
  };
}
