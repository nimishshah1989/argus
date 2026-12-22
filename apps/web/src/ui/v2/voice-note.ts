import { SPEECH_AUDIO_MAX_BYTES } from '@uptimo/shared';
import type { DictationStatus, SpeechLang } from './speech.js';

/** What the server heard in one voice note. */
export interface HeardNote {
  noteId: string;
  heard: string;
  /** The service's own English, or null when it gave none. */
  english: string | null;
}

/** What was heard beside what the person approved: the pair the glossary learns from. */
export interface ApprovedPair {
  noteId?: string;
  lang: SpeechLang;
  heard: string;
  approved: string;
  english: string;
}

/** The app's side of voice entry. Absent, or `server` false: the phone's own recogniser is used. */
export interface SpeakService {
  /** True when this plant's voice notes are read on the server. */
  server: boolean;
  /** The language the mic listens in: this person's own choice, else the plant's (ADR 0146). Absent: the phone's last pick. */
  lang?: SpeechLang;
  /** The plant's language, for "use the plant's" in the picker. */
  plantLang?: SpeechLang;
  /** Saves this person's own language; null hands the choice back to the plant. */
  setLang?: (lang: SpeechLang | null) => void;
  /** Sends one recording. Null: the server could not read it, so the phone's own recogniser takes over. */
  hear: (audio: Blob, lang: SpeechLang) => Promise<HeardNote | null>;
  approved: (pair: ApprovedPair) => void;
  /** English for words typed or corrected in Gujarati or Hindi. Null: the server could not, so the word list is used. */
  english?: (text: string, lang: SpeechLang) => Promise<string | null>;
}

/** A voice note is short: the service reads clips under 30 seconds. */
export const NOTE_MAX_MS = 28_000;
const TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg'];
/**
 * Speech needs far less than a phone records by default (iPhones were seen near 200 kbit/s on 22 Dec, which put a
 * 25-second note over the server's limit and sent the sheet to the phone's own recogniser). Safari may ignore the
 * ask, so the size is also watched while recording.
 */
const AUDIO_BITS = 48_000;
/** Data arrives every second, so a note that grows too big is stopped before the server would refuse it. */
const SLICE_MS = 1000;
/** Room left for the last slice and the container's own bytes. */
export const NOTE_MAX_BYTES = Math.floor(SPEECH_AUDIO_MAX_BYTES * 0.9);

type Scope = Pick<typeof globalThis, 'navigator'> & { MediaRecorder?: typeof MediaRecorder };
const scopeOf = (scope?: Scope): Scope => scope ?? (globalThis as unknown as Scope);

export function canRecord(scope?: Scope): boolean {
  const s = scopeOf(scope);
  return typeof s.MediaRecorder === 'function' && Boolean(s.navigator?.mediaDevices?.getUserMedia);
}

export interface Recording {
  /** Ends the recording and releases the microphone; resolves the note, typed without codec details. */
  stop: () => Promise<Blob>;
}

/** Starts recording a voice note, or says why not. `onLimit` fires when the note reaches its length limit. */
export async function startRecording(
  onLimit: () => void,
  scope?: Scope,
): Promise<Recording | Extract<DictationStatus, 'blocked' | 'noMic' | 'failed'>> {
  const s = scopeOf(scope);
  const Recorder = s.MediaRecorder;
  if (!Recorder) return 'failed';
  let stream: MediaStream;
  try {
    stream = await s.navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    // As `askMicrophone` reads it: only a refusal says "allow the microphone"; a busy or broken one is a failure.
    const name = (error as { name?: string } | null)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'blocked';
    return name === 'NotFoundError' ? 'noMic' : 'failed';
  }
  const mimeType = TYPES.find((type) => Recorder.isTypeSupported?.(type));
  const recorder = new Recorder(stream, {
    audioBitsPerSecond: AUDIO_BITS,
    ...(mimeType ? { mimeType } : {}),
  });
  const parts: Blob[] = [];
  let bytes = 0;
  let limited = false;
  const limit = () => {
    if (limited) return;
    limited = true;
    onLimit();
  };
  recorder.ondataavailable = (event) => {
    if (event.data.size === 0) return;
    parts.push(event.data);
    bytes += event.data.size;
    if (bytes >= NOTE_MAX_BYTES && recorder.state === 'recording') limit();
  };
  const timer = setTimeout(limit, NOTE_MAX_MS);
  recorder.start(SLICE_MS);
  let done: Promise<Blob> | null = null;
  const stop = () =>
    (done ??= new Promise<Blob>((resolve) => {
      clearTimeout(timer);
      limited = true;
      recorder.onstop = () => {
        for (const track of stream.getTracks()) track.stop();
        const type = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0]!;
        resolve(new Blob(parts, { type }));
      };
      if (recorder.state === 'inactive') recorder.onstop?.(new Event('stop'));
      else recorder.stop();
    }));
  return { stop };
}
