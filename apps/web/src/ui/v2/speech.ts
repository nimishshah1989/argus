/**
 * Dictation through the browser's own speech recogniser (the Web Speech API's `SpeechRecognition`, which Chrome
 * and Safari still expose as `webkitSpeechRecognition`). It is not in every browser (Firefox has none), it needs a
 * secure page, and in Chrome the audio goes to the browser vendor's speech service, so everything here degrades
 * to typing: the caller always has an editable box and the phone keyboard's own microphone.
 *
 * The way results are stitched and the recogniser restarted follows the plant's incumbent phone app, which has run
 * "Speak in Gujarati" on this floor since October 2026 (`docs/discovery/bhavin-v3/voice.js`).
 */
export const SPEECH_LANGS = ['gu-IN', 'hi-IN', 'en-IN'] as const;
export type SpeechLang = (typeof SPEECH_LANGS)[number];

/** Where dictation stands, as a key the sheet turns into words (`kit.speak.status.<key>`). */
export type DictationStatus =
  | 'idle'
  | 'starting'
  | 'listening'
  | 'stopped'
  | 'unsupported'
  | 'blocked'
  | 'noSpeech'
  | 'network'
  | 'noLanguage'
  | 'noMic'
  | 'failed';

export interface SpokenPart {
  readonly transcript: string;
  readonly isFinal: boolean;
}

/** The part of the recogniser this file uses; the browser's own object fits it, and so does a test double. */
export interface Recogniser {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult:
    | ((event: {
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
export type RecogniserCtor = new () => Recogniser;

type SpeechScope = { SpeechRecognition?: RecogniserCtor; webkitSpeechRecognition?: RecogniserCtor };

/** The browser's recogniser, or null when this browser has none. */
export function recogniserCtor(scope: unknown = globalThis): RecogniserCtor | null {
  const s = scope as SpeechScope;
  return s.SpeechRecognition ?? s.webkitSpeechRecognition ?? null;
}

/**
 * One sentence from everything the recogniser has returned so far. Android Chrome repeats earlier words in later
 * results, so the sentence is rebuilt from every result each time, and a later result that starts with an earlier
 * one replaces it (a growing sentence) instead of being added to it.
 */
/** True when `text` is `earlier` said again or grown by whole words ("oil" then "oil leak", not "oily smell"). */
const repeats = (text: string, earlier: string): boolean =>
  text === earlier || text.startsWith(`${earlier} `);

export function mergeTranscript(parts: readonly SpokenPart[]): string {
  const finals = parts.filter((p) => p.isFinal).map((p) => p.transcript.trim());
  const interim =
    parts
      .filter((p) => !p.isFinal)
      .map((p) => p.transcript.trim())
      .at(-1) ?? '';
  const out: string[] = [];
  for (const text of [...finals, interim]) {
    if (text === '') continue;
    while (out.length > 0 && repeats(text, out[out.length - 1]!)) out.pop();
    out.push(text);
  }
  return out.join(' ');
}

const ERROR_STATUS: Readonly<Record<string, DictationStatus>> = {
  'not-allowed': 'blocked',
  'service-not-allowed': 'blocked',
  'no-speech': 'noSpeech',
  network: 'network',
  'language-not-supported': 'noLanguage',
  'audio-capture': 'noMic',
};

/** What a recogniser error means for the person; null for `aborted`, which is our own stop. */
export function statusOfError(code: string): DictationStatus | null {
  return code === 'aborted' ? null : (ERROR_STATUS[code] ?? 'failed');
}

type MicDevices = {
  getUserMedia?: (c: { audio: boolean }) => Promise<{ getTracks(): { stop(): void }[] }>;
};

/**
 * Ask for the microphone before the recogniser starts, so the browser's permission question is answered first and
 * the start timeout below never fires while a person is still reading it. Resolves to null when the microphone is
 * allowed (or the browser cannot be asked), else to the status to show.
 */
export async function askMicrophone(
  devices: MicDevices | undefined = globalThis.navigator?.mediaDevices,
): Promise<DictationStatus | null> {
  if (typeof devices?.getUserMedia !== 'function') return null;
  try {
    const stream = await devices.getUserMedia({ audio: true });
    for (const track of stream.getTracks()) track.stop();
    return null;
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'blocked';
    return name === 'NotFoundError' ? 'noMic' : 'failed';
  }
}

/** How long the recogniser may take to start before it is given up on (the incumbent app's figure). */
const START_TIMEOUT_MS = 6000;

export interface DictationOptions {
  lang: SpeechLang;
  /** Text already in the box; what is heard is added after it. */
  before: string;
  onText: (text: string) => void;
  onStatus: (status: DictationStatus) => void;
  scope?: unknown;
}

/** What the recogniser's events do with one session's state; kept apart so `startDictation` stays short. */
function wire(
  rec: Recogniser,
  o: DictationOptions,
  run: { wanted: boolean; started: boolean; retried: boolean },
) {
  let kept = o.before.trim();
  let latest = kept;
  rec.onstart = () => {
    // A start that arrives after Stop or the watchdog is not a session any more.
    if (!run.wanted) return;
    run.started = true;
    o.onStatus('listening');
  };
  rec.onresult = (event) => {
    const parts = Array.from(event.results, (r) => ({
      transcript: r[0]?.transcript ?? '',
      isFinal: r.isFinal,
    }));
    latest = [kept, mergeTranscript(parts)].filter(Boolean).join(' ');
    o.onText(latest);
  };
  rec.onerror = (event) => {
    const status = statusOfError(event.error);
    if (status === null) return;
    // Silence is not a failure: keep listening. Anything else ends the session.
    if (status !== 'noSpeech') run.wanted = false;
    o.onStatus(status);
  };
  rec.onend = () => {
    if (!run.wanted) return;
    // Ending before it ever started means the phone's speech service did not take the microphone (seen on phones
    // where it is busy or switched off). One more try; a second silent end is a failure the person is told about
    // at once, instead of a restart loop under "Starting the microphone" until the watchdog gives up.
    if (!run.started) {
      if (run.retried) {
        run.wanted = false;
        o.onStatus('failed');
        return;
      }
      run.retried = true;
    }
    kept = latest;
    try {
      rec.start();
    } catch {
      run.wanted = false;
      o.onStatus('stopped');
    }
  };
}

/**
 * Start listening. The recogniser stops by itself after a pause on a phone, so it is started again until `stop()`
 * is called; what was heard before each restart is kept. Returns the stop, or null when there is no recogniser.
 */
export function startDictation(o: DictationOptions): { stop: () => void } | null {
  const Ctor = recogniserCtor(o.scope);
  if (Ctor === null) {
    o.onStatus('unsupported');
    return null;
  }
  const rec = new Ctor();
  const run = { wanted: true, started: false, retried: false };
  rec.lang = o.lang;
  rec.interimResults = true;
  rec.continuous = true;
  rec.maxAlternatives = 1;
  o.onStatus('starting');
  wire(rec, o, run);
  try {
    rec.start();
  } catch {
    o.onStatus('failed');
    return null;
  }
  const watchdog = setTimeout(() => {
    if (!run.wanted || run.started) return;
    run.wanted = false;
    rec.abort();
    o.onStatus('failed');
  }, START_TIMEOUT_MS);
  return {
    stop: () => {
      clearTimeout(watchdog);
      if (!run.wanted) return;
      run.wanted = false;
      rec.stop();
      o.onStatus('stopped');
    },
  };
}
