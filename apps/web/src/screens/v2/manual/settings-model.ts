import { modelKey } from '@uptimo/shared/machine-specs';
import type { Manual } from '@uptimo/shared/manuals';

/** Whether a manual serves any of these model keys (a manual tied to one machine is listed on that machine only). */
export function fitsModels(m: Manual, keys: readonly string[]): boolean {
  if (m.replaced) return false;
  const own = m.models.map(modelKey);
  return own.some((k) => keys.includes(k));
}

/** The Reading column: ready, failed, or how far a reading has got. */
export function readingState(m: Manual): { key: string; values?: Record<string, number> } {
  if (m.status === 'ready') return { key: 'manual.set.ready' };
  if (m.status === 'failed') return { key: 'manual.set.failed' };
  if (m.pagesRead === 0 || m.pages === 0) return { key: 'manual.set.starting' };
  return { key: 'manual.set.progress', values: { read: m.pagesRead, pages: m.pages } };
}
