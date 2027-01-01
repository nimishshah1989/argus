import type { Loaded } from '../../../ui/v2/screen-states.js';

/** A query as the kit's screen states read it: error, ready with its model, or loading. */
export function loadedOf<T>(read: {
  isError: boolean;
  data: T | undefined;
  refetch: () => unknown;
}): Loaded<T> {
  const retry = () => void read.refetch();
  if (read.isError) return { state: 'error', retry };
  return read.data ? { state: 'ready', model: read.data, retry } : { state: 'loading', retry };
}
