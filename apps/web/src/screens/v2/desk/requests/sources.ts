import type { RequestSource } from './kinds.js';
import { useTravelSource } from '../../travel/request-source.js';
import { useLeaveSource } from './leave-source.js';

/** Every kind a person can ask for (ADR 0430). Travel and expense claims join here from their own module. */
export function useRequestSources(): RequestSource[] {
  return [useLeaveSource(), useTravelSource()];
}
