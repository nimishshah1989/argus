import { ApiError } from '../../../api.js';
import type { MessageKey } from '@uptimo/shared/i18n';

/** One person this shared phone may act as (GET /auth/acting). */
export type WhoChoice = { id: string; name: string; inCell?: boolean };

/**
 * The "Your name" options: the people of this phone's cell first, then the rest, each part sorted by name
 * (`localeCompare`); the input is left untouched.
 */
export function whoChoices(people: readonly WhoChoice[]): WhoChoice[] {
  return [...people].sort(
    (a, b) => Number(Boolean(b.inCell)) - Number(Boolean(a.inCell)) || a.name.localeCompare(b.name),
  );
}

/**
 * What the screen says when choosing fails: an `ApiError` on field `actingPersonId` is `signin.chooseName`; anything
 * else is null (the caller shows kit.wizard.error). Moved unchanged from v1 `faces/signin/who.tsx`.
 */
export function whoError(error: unknown): MessageKey | null {
  return error instanceof ApiError && error.field === 'actingPersonId' ? 'signin.chooseName' : null;
}
