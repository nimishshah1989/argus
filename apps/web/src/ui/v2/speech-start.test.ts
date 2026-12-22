import { describe, expect, it } from 'vitest';
import { startDictation, type DictationStatus, type Recogniser } from './speech.js';

/** A recogniser that ends without ever starting: the phone's speech service never took the microphone. */
class SilentRecogniser implements Recogniser {
  static last: SilentRecogniser | null = null;
  lang = '';
  interimResults = false;
  continuous = false;
  maxAlternatives = 0;
  onstart: Recogniser['onstart'] = null;
  onresult: Recogniser['onresult'] = null;
  onerror: Recogniser['onerror'] = null;
  onend: Recogniser['onend'] = null;
  starts = 0;
  constructor() {
    SilentRecogniser.last = this;
  }
  start() {
    this.starts += 1;
  }
  stop() {}
  abort() {}
}

function listen() {
  const statuses: DictationStatus[] = [];
  startDictation({
    lang: 'hi-IN',
    before: '',
    onText: () => undefined,
    onStatus: (s) => statuses.push(s),
    scope: { webkitSpeechRecognition: SilentRecogniser },
  });
  return { statuses, rec: SilentRecogniser.last! };
}

describe('kit speech: a recogniser that never starts', () => {
  it('tries once more, then says it failed at once instead of looping', () => {
    const { rec, statuses } = listen();
    rec.onend?.();
    expect(rec.starts).toBe(2);
    expect(statuses.at(-1)).toBe('starting');
    rec.onend?.();
    expect(rec.starts).toBe(2);
    expect(statuses.at(-1)).toBe('failed');
  });

  it('keeps restarting after pauses once it has really started', () => {
    const { rec, statuses } = listen();
    rec.onstart?.();
    for (let i = 0; i < 3; i += 1) rec.onend?.();
    expect(rec.starts).toBe(4);
    expect(statuses.at(-1)).toBe('listening');
  });
});
