import type { PoolClient } from 'pg';
import {
  aiConsentSchema,
  aiMonthlyCapUsdSchema,
  consentCovers,
  type AiFeatureName,
  type AiOutcome,
} from '@uptimo/shared';
import { setting } from '../plant/index.js';
import type { AiConfig } from './config.js';
import { maxCallCostMicroUsd, monthStartUtc } from './limits.js';
import { monthCostMicroUsd } from './repo.js';

type Db = Pick<PoolClient, 'query'>;

/**
 * Features that send no company data needing its consent (ADR 0382, Nimish 30 Dec): the plate photo, read in India,
 * and a machine's make and model words. They run on every company without a consent row; the monthly cap still
 * applies (`capReached`, the company's own or the default).
 */
export const CONSENT_FREE: readonly AiFeatureName[] = ['machine_plate', 'model_lookup'];

/**
 * Gates inside transaction 1. Whenever a real provider is in use (a key is set), the plant's consent comes first,
 * on staging too, because staging holds a real plant's tickets. In production the plant's monthly cap must also be
 * set; elsewhere the default cap applies (`capReached`). With no key the fake answers and nothing is gated. The
 * consent must cover this feature (ADR 0381). Consent-free features skip both (ADR 0382). Null means pass.
 */
export async function gateRealCalls(
  tx: Db,
  tenantId: string,
  config: AiConfig,
  feature: AiFeatureName,
): Promise<AiOutcome | null> {
  if (!config.production && config.apiKey === null) return null;
  if (CONSENT_FREE.includes(feature)) return null;
  const consent = aiConsentSchema.safeParse(await setting(tx, tenantId, 'ai.consent'));
  if (!consent.success || !consentCovers(consent.data, feature)) return 'no_consent';
  if (!config.production) return null;
  const cap = aiMonthlyCapUsdSchema.safeParse(await setting(tx, tenantId, 'ai.monthlyCapUsd'));
  return cap.success ? null : 'cap_reached';
}

/** Worst-case input a picture adds (Anthropic sizes an image at about width x height / 750, capped near 1,600). */
const IMAGE_TOKENS = 1_600;
/** Worst-case input the pages of one search add. */
const SEARCH_TOKENS = 15_000;

/** Whether this call, at its worst case, would take the plant past its monthly cap (or the default one). */
export async function capReached(
  tx: Db,
  tenantId: string,
  config: AiConfig,
  call: { now: Date; bytes: number; maxOutputTokens?: number; images: number; searches: number },
): Promise<boolean> {
  const set = aiMonthlyCapUsdSchema.safeParse(await setting(tx, tenantId, 'ai.monthlyCapUsd'));
  const capUsd = set.success ? set.data : config.defaultMonthlyCapUsd;
  const spent = await monthCostMicroUsd(tx, tenantId, monthStartUtc(call.now));
  const worst = maxCallCostMicroUsd(call.bytes, config, call.maxOutputTokens, {
    inputTokens: call.images * IMAGE_TOKENS + call.searches * SEARCH_TOKENS,
    searches: call.searches,
  });
  return spent + worst > capUsd * 1_000_000;
}
