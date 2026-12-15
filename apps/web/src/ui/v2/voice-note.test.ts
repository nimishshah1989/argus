import { describe, expect, it, vi } from 'vitest';
import { canRecord, NOTE_MAX_MS, startRecording } from './voice-note.js';

function scope(o: { supported?: string[]; refuse?: string } = {}) {
  const stopped: string[] = [];
  class Recorder {
    static isTypeSupported = (type: string) => (o.supported ?? ['audio/webm']).includes(type);
    static made: Recorder[] = [];
    state = 'inactive';
    mimeType: string;
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    constructor(_stream: unknown, options?: { mimeType?: string }) {
      this.mimeType = options?.mimeType ? `${options.mimeType};codecs=opus` : '';
      Recorder.made.push(this);
    }
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['abcd']) });
      this.onstop?.();
    }
  }
  const getUserMedia = () =>
    o.refuse
      ? Promise.reject(Object.assign(new Error('no'), { name: o.refuse }))
      : Promise.resolve({ getTracks: () => [{ stop: () => stopped.push('track') }] });
  const value = { MediaRecorder: Recorder, navigator: { mediaDevices: { getUserMedia } } };
  return { value: value as never, Recorder, stopped };
}

describe('voice note recording', () => {
  it('records in a type the phone supports and hands back a note typed without codec details', async () => {
    const s = scope({ supported: ['audio/mp4'] });
    expect(canRecord(s.value)).toBe(true);
    const recording = await startRecording(() => undefined, s.value);
    if (typeof recording === 'string') throw new Error(recording);
    const note = await recording.stop();
    expect(note.type).toBe('audio/mp4');
    expect(note.size).toBe(4);
    expect(s.stopped).toEqual(['track']);
    // A second stop is the same note, not a second recording.
    expect(await recording.stop()).toBe(note);
  });

  it('says why when the microphone is refused or missing, and that a phone without a recorder cannot record', async () => {
    expect(await startRecording(() => undefined, scope({ refuse: 'NotAllowedError' }).value)).toBe(
      'blocked',
    );
    expect(await startRecording(() => undefined, scope({ refuse: 'NotFoundError' }).value)).toBe(
      'noMic',
    );
    // A microphone that is busy or broken is not a refusal: the "allow the microphone" help would mislead.
    expect(await startRecording(() => undefined, scope({ refuse: 'NotReadableError' }).value)).toBe(
      'failed',
    );
    expect(canRecord({ navigator: {} } as never)).toBe(false);
  });

  it('calls the limit when the note reaches its length, and not after a stop', async () => {
    vi.useFakeTimers();
    try {
      const onLimit = vi.fn();
      const first = await startRecording(onLimit, scope().value);
      vi.advanceTimersByTime(NOTE_MAX_MS);
      expect(onLimit).toHaveBeenCalledTimes(1);
      if (typeof first !== 'string') await first.stop();
      const second = await startRecording(onLimit, scope().value);
      if (typeof second !== 'string') await second.stop();
      vi.advanceTimersByTime(NOTE_MAX_MS * 2);
      expect(onLimit).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
