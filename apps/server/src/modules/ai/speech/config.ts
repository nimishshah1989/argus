import { createSarvamProvider } from './sarvam.js';
import type { SpeechProvider } from './provider.js';

export interface SpeechConfig {
  apiKey: string | null;
  timeoutMs: number;
  /** Voice notes one plant may send in a day; at 30 seconds each, 300 notes is 150 minutes. */
  dailyNotes: number;
}

type Env = Record<string, string | undefined>;
const present = (value: string | undefined): string | null =>
  value !== undefined && value.trim() !== '' ? value.trim() : null;

/** Reads the speech settings once at start. Messages name a variable, never a value. */
export function speechConfigFromEnv(env: Env): SpeechConfig {
  const dailyNotes = Number(present(env.SPEECH_DAILY_NOTES) ?? 300);
  if (!Number.isInteger(dailyNotes) || dailyNotes < 1 || dailyNotes > 10_000)
    throw new Error('Speech config: SPEECH_DAILY_NOTES must be an integer from 1 to 10000');
  return { apiKey: present(env.SARVAM_API_KEY), timeoutMs: 20_000, dailyNotes };
}

/** No key, no provider: there is no pretend transcription outside tests, so the phone's own recogniser is used. */
export function pickSpeechProvider(config: SpeechConfig): SpeechProvider | null {
  return config.apiKey === null
    ? null
    : createSarvamProvider({ apiKey: config.apiKey, timeoutMs: config.timeoutMs });
}
