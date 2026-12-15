// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  askMicrophone,
  mergeTranscript,
  recogniserCtor,
  startDictation,
  statusOfError,
  type DictationStatus,
  type Recogniser,
} from './speech.js';

class FakeRecogniser implements Recogniser {
  static last: FakeRecogniser | null = null;
  static failStart = false;
  lang = '';
  interimResults = false;
  continuous = false;
  maxAlternatives = 0;
  onstart: Recogniser['onstart'] = null;
  onresult: Recogniser['onresult'] = null;
  onerror: Recogniser['onerror'] = null;
  onend: Recogniser['onend'] = null;
  starts = 0;
  stopped = false;
  aborted = false;
  constructor() {
    FakeRecogniser.last = this;
  }
  start() {
    if (FakeRecogniser.failStart) throw new Error('busy');
    this.starts += 1;
  }
  stop() {
    this.stopped = true;
  }
  abort() {
    this.aborted = true;
  }
  say(...parts: [string, boolean][]) {
    this.onresult?.({
      results: parts.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })),
    });
  }
}

function listen(before = '') {
  const texts: string[] = [];
  const statuses: DictationStatus[] = [];
  const session = startDictation({
    lang: 'gu-IN',
    before,
    onText: (t) => texts.push(t),
    onStatus: (s) => statuses.push(s),
    scope: { webkitSpeechRecognition: FakeRecogniser },
  });
  return { texts, statuses, session, rec: FakeRecogniser.last! };
}

afterEach(() => {
  FakeRecogniser.failStart = false;
  vi.useRealTimers();
});

describe('kit speech: finding the recogniser', () => {
  it('takes the standard name, then the webkit name, else none', () => {
    const A = class {} as never;
    const B = class {} as never;
    expect(recogniserCtor({ SpeechRecognition: A, webkitSpeechRecognition: B })).toBe(A);
    expect(recogniserCtor({ webkitSpeechRecognition: B })).toBe(B);
    expect(recogniserCtor({})).toBeNull();
  });

  it('says unsupported and starts nothing in a browser without one', () => {
    const statuses: DictationStatus[] = [];
    const session = startDictation({
      lang: 'gu-IN',
      before: '',
      onText: () => undefined,
      onStatus: (s) => statuses.push(s),
      scope: {},
    });
    expect(session).toBeNull();
    expect(statuses).toEqual(['unsupported']);
  });
});

describe('kit speech: one sentence from many results', () => {
  it('joins final results and the newest interim one', () => {
    expect(
      mergeTranscript([
        { transcript: 'મશીન બંધ છે', isFinal: true },
        { transcript: ' કૂલન્ટ', isFinal: false },
      ]),
    ).toBe('મશીન બંધ છે કૂલન્ટ');
  });

  it('a new phrase that only shares its first letters with the last one is kept beside it', () => {
    expect(
      mergeTranscript([
        { transcript: 'oil', isFinal: true },
        { transcript: 'oily smell', isFinal: true },
      ]),
    ).toBe('oil oily smell');
  });

  it('a later result that repeats an earlier one replaces it (Android Chrome)', () => {
    expect(
      mergeTranscript([
        { transcript: 'oil', isFinal: true },
        { transcript: 'oil leak', isFinal: true },
        { transcript: 'oil leak from pipe', isFinal: false },
      ]),
    ).toBe('oil leak from pipe');
  });

  it('is empty for nothing heard', () => {
    expect(mergeTranscript([{ transcript: '  ', isFinal: false }])).toBe('');
  });
});

describe('kit speech: a dictation session', () => {
  it('asks for the language, interim and continuous results, and reports listening', () => {
    const { rec, statuses } = listen();
    expect([rec.lang, rec.interimResults, rec.continuous]).toEqual(['gu-IN', true, true]);
    rec.onstart?.();
    expect(statuses).toEqual(['starting', 'listening']);
  });

  it('adds what is heard after the text already in the box', () => {
    const { rec, texts } = listen('પહેલું વાક્ય');
    rec.say(['મોટર ગરમ', false]);
    expect(texts.at(-1)).toBe('પહેલું વાક્ય મોટર ગરમ');
  });

  it('starts again when the phone ends the session, keeping what was heard', () => {
    const { rec, texts } = listen();
    rec.say(['મોટર ગરમ', true]);
    rec.onend?.();
    expect(rec.starts).toBe(2);
    rec.say(['અવાજ આવે છે', true]);
    expect(texts.at(-1)).toBe('મોટર ગરમ અવાજ આવે છે');
  });

  it('stop ends it for good', () => {
    const { rec, session, statuses } = listen();
    session?.stop();
    rec.onend?.();
    expect(rec.stopped).toBe(true);
    expect(rec.starts).toBe(1);
    expect(statuses.at(-1)).toBe('stopped');
  });

  it('a blocked microphone ends the session and says so; silence does not', () => {
    const { rec, statuses } = listen();
    rec.onerror?.({ error: 'no-speech' });
    rec.onend?.();
    expect(rec.starts).toBe(2);
    rec.onerror?.({ error: 'not-allowed' });
    rec.onend?.();
    expect(rec.starts).toBe(2);
    expect(statuses.slice(-2)).toEqual(['noSpeech', 'blocked']);
  });

  it('gives up when the recogniser never starts', () => {
    vi.useFakeTimers();
    const { rec, statuses } = listen();
    vi.advanceTimersByTime(6000);
    expect(rec.aborted).toBe(true);
    expect(statuses.at(-1)).toBe('failed');
  });

  it('says failed when the recogniser cannot be started at all', () => {
    FakeRecogniser.failStart = true;
    const { session, statuses } = listen();
    expect(session).toBeNull();
    expect(statuses.at(-1)).toBe('failed');
  });

  it('names every recogniser error, and treats our own abort as nothing', () => {
    expect(statusOfError('aborted')).toBeNull();
    expect(statusOfError('network')).toBe('network');
    expect(statusOfError('language-not-supported')).toBe('noLanguage');
    expect(statusOfError('audio-capture')).toBe('noMic');
    expect(statusOfError('service-not-allowed')).toBe('blocked');
    expect(statusOfError('something-new')).toBe('failed');
  });
});

describe('kit speech: asking for the microphone first', () => {
  const refusal = (name: string) => () => Promise.reject(Object.assign(new Error(name), { name }));

  it('releases the microphone at once when it is allowed', async () => {
    const stop = vi.fn();
    const getUserMedia = () => Promise.resolve({ getTracks: () => [{ stop }] });
    expect(await askMicrophone({ getUserMedia })).toBeNull();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('names a refusal, a missing microphone and anything else', async () => {
    expect(await askMicrophone({ getUserMedia: refusal('NotAllowedError') })).toBe('blocked');
    expect(await askMicrophone({ getUserMedia: refusal('NotFoundError') })).toBe('noMic');
    expect(await askMicrophone({ getUserMedia: refusal('AbortError') })).toBe('failed');
  });

  it('lets the recogniser try when the browser cannot be asked', async () => {
    expect(await askMicrophone({})).toBeNull();
  });
});
