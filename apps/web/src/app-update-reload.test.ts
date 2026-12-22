import { describe, expect, it, vi } from 'vitest';
import { reloadOnUpdate } from './app-update.js';

describe('reloadOnUpdate', () => {
  it('does not reload when the first install takes over a page that had no worker', () => {
    const reload = vi.fn();
    const onChange = reloadOnUpdate(false, reload);
    onChange();
    expect(reload).not.toHaveBeenCalled();
    // A later update on the same page does reload.
    onChange();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads once when an update takes over a page that already had a worker', () => {
    const reload = vi.fn();
    const onChange = reloadOnUpdate(true, reload);
    onChange();
    onChange();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
