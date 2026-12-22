import { describe, expect, it, vi } from 'vitest';
import { afterNote } from './speak-state.js';
import { NOTE_MAX_BYTES, startRecording } from './voice-note.js';

/** A recorder that hands out data when the test says, like a phone recording in one-second slices. */
function scope() {
  const made: Array<{
    options: Record<string, unknown> | undefined;
    slice: number | undefined;
    push: (bytes: number) => void;
  }> = [];
  class Recorder {
    static isTypeSupported = (type: string) => type === 'audio/mp4';
    state = 'inactive';
    mimeType = 'audio/mp4';
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    constructor(_stream: unknown, options?: Record<string, unknown>) {
      made.push({
        options,
        slice: undefined,
        push: (bytes) => this.ondataavailable?.({ data: new Blob([new Uint8Array(bytes)]) }),
      });
    }
    start(slice?: number) {
      this.state = 'recording';
      made.at(-1)!.slice = slice;
    }
    stop() {
      this.state = 'inactive';
      this.onstop?.();
    }
  }
  const getUserMedia = () => Promise.resolve({ getTracks: () => [{ stop: () => undefined }] });
  return {
    value: { MediaRecorder: Recorder, navigator: { mediaDevices: { getUserMedia } } } as never,
    made,
  };
}

describe('voice note size (22 Dec: a long iPhone note went over the server limit)', () => {
  it('asks for speech-sized audio and records in one-second slices', async () => {
    const s = scope();
    const recording = await startRecording(() => undefined, s.value);
    if (typeof recording === 'string') throw new Error(recording);
    expect(s.made[0]!.options).toEqual({ audioBitsPerSecond: 48_000, mimeType: 'audio/mp4' });
    expect(s.made[0]!.slice).toBe(1000);
    await recording.stop();
  });

  it('stops a note that grows near the limit once, before the server would refuse it', async () => {
    const s = scope();
    const onLimit = vi.fn();
    const recording = await startRecording(onLimit, s.value);
    if (typeof recording === 'string') throw new Error(recording);
    s.made[0]!.push(NOTE_MAX_BYTES - 10);
    expect(onLimit).not.toHaveBeenCalled();
    s.made[0]!.push(20);
    s.made[0]!.push(20);
    expect(onLimit).toHaveBeenCalledTimes(1);
    const note = await recording.stop();
    expect(note.size).toBe(NOTE_MAX_BYTES + 30);
  });
});

describe('a note the server could not read', () => {
  it('asks for the note again once, and only a second failure in a row moves to the phone', () => {
    const first = afterNote(0, false);
    expect(first).toEqual({ failures: 1, status: 'noteFailed' });
    expect(afterNote(first.failures, false)).toEqual({ failures: 2, status: 'notePhone' });
    // A note that is read clears the count: failures far apart never switch the sheet.
    expect(afterNote(afterNote(first.failures, true).failures, false).status).toBe('noteFailed');
  });
});
