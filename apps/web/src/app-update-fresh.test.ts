import { describe, expect, it, vi } from 'vitest';
import {
  RESUME_AFTER_MS,
  busy,
  pageEntry,
  reloadOnUpdate,
  updateOnResume,
  workerHasEntry,
} from './app-update.js';

const idle = { keptReport: false, typedHere: false, dialogOpen: false };

/** Nimish, 23 Dec: after a release a reload still showed the old app until someone pressed "Update now". */
describe('a new release after a reload or a return to the app', () => {
  it('reads the page’s own script as the worker’s precache names it', () => {
    const doc = {
      querySelector: () => ({ src: 'https://demo.example/assets/index-AbC123.js' }),
    } as unknown as Pick<Document, 'querySelector'>;
    expect(pageEntry(doc)).toBe('assets/index-AbC123.js');
    expect(pageEntry({ querySelector: () => null } as never)).toBe('');
  });

  it('asks the waiting worker whether it holds that script, and takes no answer as no', async () => {
    const answering = {
      postMessage: (message: { entry: string }, [port]: MessagePort[]) =>
        port?.postMessage(message.entry === 'assets/index-new.js'),
    };
    await expect(workerHasEntry(answering as never, 'assets/index-new.js')).resolves.toBe(true);
    await expect(workerHasEntry(answering as never, 'assets/index-old.js')).resolves.toBe(false);
    await expect(workerHasEntry({ postMessage: () => undefined }, 'x', 20)).resolves.toBe(false);
    await expect(workerHasEntry(answering as never, '')).resolves.toBe(false);
  });

  it('does not reload when the page let a worker of its own version take over', () => {
    const reload = vi.fn();
    let quiet = true;
    const onChange = reloadOnUpdate(true, reload, () => quiet);
    onChange();
    expect(reload).not.toHaveBeenCalled();
    quiet = false;
    onChange();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('updates on coming back after a while, never under someone in the middle of something', () => {
    expect(updateOnResume(RESUME_AFTER_MS, idle)).toBe(true);
    expect(updateOnResume(RESUME_AFTER_MS - 1, idle)).toBe(false);
    for (const key of ['keptReport', 'typedHere', 'dialogOpen'] as const) {
      const state = { ...idle, [key]: true };
      expect(busy(state), key).toBe(true);
      expect(updateOnResume(RESUME_AFTER_MS * 10, state), key).toBe(false);
    }
  });
});
