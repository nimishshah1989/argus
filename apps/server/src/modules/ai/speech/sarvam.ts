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

/**
 * Sarvam speech-to-text (ADR 0105). One call reads the note in the language spoken; for Gujarati and Hindi a second
 * call asks for English. A failed English call is not a failure: the rule path makes the English instead,
 * and the result says why so the caller can log it.
 */
export function createSarvamProvider(options: SarvamOptions): SpeechProvider {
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
      const result: SpeechResult = { heard, english: english === '' ? null : english };
      return englishFailed ? { ...result, englishFailed } : result;
    },
  };
}
