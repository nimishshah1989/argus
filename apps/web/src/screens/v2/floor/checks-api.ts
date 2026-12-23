import type { PmCheckItem, PmChecksReply, PmCheckTick } from '@uptimo/shared';
import { http } from '../../../data/index.js';

/** The checks ticked at the machine (ADR 0278). */
const CHECKS = '/api/v1/pm/checks';
export const CHECKS_KEY = ['pm-checks'] as const;

export const getChecks = (): Promise<PmChecksReply> => http(CHECKS);

export const tickCheck = (tick: PmCheckTick): Promise<PmCheckItem> =>
  http(CHECKS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(tick),
  });
