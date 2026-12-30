import type { SetupStep } from '@uptimo/shared/setup';
import { holds } from '../../../data/index.js';
import { PLANT_PAGES } from '../settings/pages.js';
import { pageOf } from './model.js';

/**
 * Where a list opens for this login: its own Settings page when the login may open it, else its tab of the setup sheet
 * (a "Setup only" login, ADR 0365, opens no other Settings page).
 */
export function openPath(step: SetupStep, role: string | undefined): string {
  const page = pageOf(step);
  const spec = PLANT_PAGES.find((p) => `/settings/${p.page}` === page);
  return spec && holds(role, spec.needs) ? page : `/settings/setup?sheet=${step}`;
}

/** Whether this login may open the list's own page. */
export const opensListPage = (step: SetupStep, role: string | undefined): boolean =>
  openPath(step, role) === pageOf(step);
