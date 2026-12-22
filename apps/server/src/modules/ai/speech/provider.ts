import type { SpeechLang } from '@uptimo/shared';

export interface SpeechRequest {
  audio: Buffer;
  mime: string;
  lang: SpeechLang;
  /** Words the plant uses, sent as hints. The provider may take fewer. */
  keyTerms: readonly string[];
}
export interface SpeechResult {
  /** What was said, in the script of the language spoken. */
  heard: string;
  /** The provider's own English, or null when it gives none. */
  english: string | null;
  /** Why English was asked for and not given; the note itself is still good. */
  englishFailed?: SpeechErrorCode;
}
export interface SpeechProvider {
  /** Stored on every note: which service and model read it. */
  readonly ref: string;
  transcribe(request: SpeechRequest): Promise<SpeechResult>;
  /** Words typed or corrected in Gujarati or Hindi, put into English. Absent: the service cannot. */
  english?(text: string, lang: SpeechLang): Promise<string>;
}

export type SpeechErrorCode = 'provider_error' | 'rate_limited' | 'provider_rejected';
export class SpeechProviderError extends Error {
  constructor(
    readonly code: SpeechErrorCode,
    detail = '',
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'SpeechProviderError';
  }
}
