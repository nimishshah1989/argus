import type { PoolClient } from 'pg';
import {
  APPROVAL_STEPS_SETTING,
  DEFAULT_APPROVAL_STEPS,
  approvalStepsSettingSchema,
  type RequestKind,
  type ApprovalStep,
} from '@uptimo/shared/approval-steps';
import {
  LEAVE_SETTINGS_KEY,
  DEFAULT_LEAVE_SETTINGS,
  leaveSettingsSchema,
  type LeaveSettings,
} from '@uptimo/shared/leave';
import { setting } from './repo/reads.js';

type Db = Pick<PoolClient, 'query'>;

/**
 * The steps a kind of request passes before it counts (ADR 0430): the company's own, or the default one-step head
 * sign-off where it has set none or what it stored no longer reads. Leave and travel claims both ask here.
 */
export async function approvalStepsOf(
  tx: Db,
  tenantId: string,
  kind: RequestKind,
): Promise<{ steps: ApprovalStep[]; isDefault: boolean }> {
  const parsed = approvalStepsSettingSchema.safeParse(
    await setting(tx, tenantId, APPROVAL_STEPS_SETTING),
  );
  const own = parsed.success ? parsed.data[kind] : undefined;
  return own
    ? { steps: own, isDefault: false }
    : { steps: [...DEFAULT_APPROVAL_STEPS], isDefault: true };
}

/** The company's leave types and leave year (ADR 0431), or the default single type. */
export async function leaveSettingsOf(tx: Db, tenantId: string): Promise<LeaveSettings> {
  const parsed = leaveSettingsSchema.safeParse(await setting(tx, tenantId, LEAVE_SETTINGS_KEY));
  return parsed.success ? parsed.data : DEFAULT_LEAVE_SETTINGS;
}
