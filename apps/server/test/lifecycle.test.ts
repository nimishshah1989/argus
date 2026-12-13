import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { closeOnSignal, logFatalErrors, type ProcessLike } from '../src/kernel/index.js';

function fakeProcess() {
  const emitter = new EventEmitter();
  const exits: number[] = [];
  const proc: ProcessLike = {
    on: (event, listener) => emitter.on(event, listener),
    once: (event, listener) => emitter.once(event, listener),
    exit: (code = 0) => {
      exits.push(code);
    },
  };
  return { emitter, exits, proc };
}

describe('logFatalErrors', () => {
  it('writes a crash as one JSON line at fatal level, which the CloudWatch filter matches, then exits 1', () => {
    const { emitter, exits, proc } = fakeProcess();
    const lines: string[] = [];
    logFatalErrors(proc, (line) => lines.push(line));
    emitter.emit('uncaughtException', new Error('boom'));
    emitter.emit('unhandledRejection', 'plain reason');
    expect(lines.map((line) => JSON.parse(line).level)).toEqual([60, 60]);
    expect(JSON.parse(lines[0]!).error).toBe('boom');
    expect(JSON.parse(lines[1]!).error).toBe('plain reason');
    expect(exits).toEqual([1, 1]);
  });
});

describe('closeOnSignal', () => {
  it('closes once on SIGTERM, then exits 0', async () => {
    const { emitter, exits, proc } = fakeProcess();
    const close = vi.fn(async () => undefined);
    closeOnSignal(close, proc, 1000, () => undefined);
    emitter.emit('SIGTERM');
    emitter.emit('SIGINT');
    await vi.waitFor(() => expect(exits).toEqual([0]));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('exits 1 when closing fails', async () => {
    const { emitter, exits, proc } = fakeProcess();
    closeOnSignal(
      async () => Promise.reject(new Error('stuck')),
      proc,
      1000,
      () => undefined,
    );
    emitter.emit('SIGINT');
    await vi.waitFor(() => expect(exits).toEqual([1]));
  });

  it('exits 1 when closing outlasts the grace period', async () => {
    vi.useFakeTimers();
    try {
      const { emitter, exits, proc } = fakeProcess();
      closeOnSignal(
        () => new Promise<void>(() => undefined),
        proc,
        50,
        () => undefined,
      );
      emitter.emit('SIGTERM');
      await vi.advanceTimersByTimeAsync(60);
      expect(exits).toEqual([1]);
    } finally {
      vi.useRealTimers();
    }
  });
});
