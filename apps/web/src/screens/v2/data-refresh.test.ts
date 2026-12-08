import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoadState } from '../../ui/v2/screen-states.js';
import { keepFresh, REFRESH_MS, type Visibility } from './data.js';

type R = { state: LoadState; model?: { n: number } };

/** A document whose visibility the test sets, and whose change it fires. */
function page(state: DocumentVisibilityState = 'visible') {
  let listener: (() => void) | undefined;
  const doc = {
    visibilityState: state,
    addEventListener: (_: string, l: () => void) => void (listener = l),
    removeEventListener: () => void (listener = undefined),
  };
  return {
    doc: doc as unknown as Visibility,
    set: (s: DocumentVisibilityState) => {
      doc.visibilityState = s;
      listener?.();
    },
    listening: () => listener !== undefined,
  };
}

/** A load that answers from a list, one per call; the last answer repeats. */
function answers(...list: R[]) {
  const once = vi.fn(() => Promise.resolve(list.length > 1 ? list.shift()! : list[0]!));
  return once;
}

const ready = (n: number): R => ({ state: 'ready', model: { n } });

describe('keepFresh: a live screen keeps itself up to date', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows the first answer, then a changed one at the next refresh', async () => {
    const show = vi.fn();
    const once = answers(ready(1), ready(2));
    keepFresh(once, show, page().doc);
    await vi.advanceTimersByTimeAsync(0);
    expect(show).toHaveBeenLastCalledWith(ready(1));
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(show).toHaveBeenLastCalledWith(ready(2));
  });

  it('does not redraw when the answer is the same', async () => {
    const show = vi.fn();
    keepFresh(answers(ready(1)), show, page().doc);
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 3);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('keeps the figures on screen when a background read fails, and heals a first failure', async () => {
    const show = vi.fn();
    keepFresh(answers(ready(1), { state: 'offline' }, ready(1)), show, page().doc);
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 2);
    expect(show).toHaveBeenCalledTimes(1);

    const healed = vi.fn();
    keepFresh(answers({ state: 'error' }, ready(3)), healed, page().doc);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(healed).toHaveBeenLastCalledWith(ready(3));
  });

  it('does not read while the tab is hidden, and reads as soon as it comes back', async () => {
    const show = vi.fn();
    const tab = page('hidden');
    const once = answers(ready(1), ready(2));
    keepFresh(once, show, tab.doc);
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 3);
    expect(once).toHaveBeenCalledTimes(1);
    tab.set('visible');
    await vi.advanceTimersByTimeAsync(0);
    expect(show).toHaveBeenLastCalledWith(ready(2));
  });

  it('loads once without a document (the frozen gallery, a test provider) and stops when the screen goes', async () => {
    const once = answers(ready(1));
    keepFresh(once, vi.fn());
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 3);
    expect(once).toHaveBeenCalledTimes(1);

    const tab = page();
    const later = answers(ready(1));
    const stop = keepFresh(later, vi.fn(), tab.doc);
    stop();
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 3);
    expect(later).toHaveBeenCalledTimes(1);
    expect(tab.listening()).toBe(false);
  });
});
