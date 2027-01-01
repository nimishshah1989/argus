import type { z } from 'zod';
import {
  aiMonthlyCapUsdSchema,
  auditFormsSchema,
  companyLanguageSchema,
  companyNameSchema,
  companyTimeZoneSchema,
  featuresSchema,
  i18nOverridesSchema,
  PM_NOTICE_DAYS_SETTING,
  pmNoticeDaysSchema,
  severityMatrixSchema,
  SETUP_TARGETS_SETTING,
  setupTargetsSchema,
  SPEECH_PLANT_SETTING,
  speechLanguageSchema,
} from '@uptimo/shared';
import { APPROVAL_STEPS_SETTING, approvalStepsSettingSchema } from '@uptimo/shared/approval-steps';
import { LEAVE_SETTINGS_KEY, leaveSettingsSchema } from '@uptimo/shared/leave';
import {
  canSettingsAi,
  canSettingsLists,
  canSettingsSla,
  canSetupFill,
  type ActorContext,
} from '@uptimo/domain';

interface WritableSetting {
  schema: z.ZodTypeAny;
  /** The permissions-matrix row that says who may change it (DOMAIN §3). */
  allow: (actor: ActorContext) => boolean;
  /** Set for a company profile key: the value lives on the plant's own record, not in `setting`. */
  profile?: 'name' | 'language' | 'timeZone';
}

/**
 * The only settings `PUT /settings/:key` will write. Anything else is read-only here: `ai.consent` has
 * no write path yet (D22: admin-only, audited, with the signed file), so it is deliberately not listed.
 * SLA policies have their own route.
 */
const WRITABLE: Record<string, WritableSetting> = {
  features: { schema: featuresSchema, allow: canSettingsLists },
  // The plant's own Gujarati, laid over the bundled catalogue at load (D7, D17): admin and head only.
  'i18n.overrides': { schema: i18nOverridesSchema, allow: canSettingsLists },
  // The controlled-form headers the Audit pack prints (ADR 0145): form number, revision, who prepared and approved.
  'audit.forms': { schema: auditFormsSchema, allow: canSettingsLists },
  severity_matrix: { schema: severityMatrixSchema, allow: canSettingsSla },
  'ai.monthlyCapUsd': { schema: aiMonthlyCapUsdSchema, allow: canSettingsAi },
  // How many days ahead production is asked to confirm a planned PM (ADR 0095): head and admin.
  [PM_NOTICE_DAYS_SETTING]: { schema: pmNoticeDaysSchema, allow: canSettingsLists },
  // The language the floor mic listens in (ADR 0146): head and admin.
  [SPEECH_PLANT_SETTING]: { schema: speechLanguageSchema, allow: canSettingsLists },
  // How many machines and people the company has, and the lists it does not keep: setup progress counts against them
  // (ADR 0361). Also written by loading the setup workbook's "Your company" tab.
  // The company's own totals: whoever may fill setup, a "Setup only" login included (ADR 0365).
  [SETUP_TARGETS_SETTING]: {
    schema: setupTargetsSchema,
    allow: (ctx) => canSettingsLists(ctx) || canSetupFill(ctx),
  },
  // Who signs leave requests and travel claims, step by step (ADR 0430): head and admin.
  [APPROVAL_STEPS_SETTING]: { schema: approvalStepsSettingSchema, allow: canSettingsLists },
  // The company's leave types, their yearly days and the month a leave year starts (ADR 0431): head and admin.
  [LEAVE_SETTINGS_KEY]: { schema: leaveSettingsSchema, allow: canSettingsLists },
  'company.name': { schema: companyNameSchema, allow: canSettingsLists, profile: 'name' },
  'company.language': {
    schema: companyLanguageSchema,
    allow: canSettingsLists,
    profile: 'language',
  },
  'company.timeZone': {
    schema: companyTimeZoneSchema,
    allow: canSettingsLists,
    profile: 'timeZone',
  },
};

const enforcesPasswordChange = (features: unknown): boolean =>
  (features as { enforcePasswordChange?: unknown } | null | undefined)?.enforcePasswordChange ===
  true;

/**
 * What our own support staff may not write under a grant (D29): the AI monthly cap, and the plant's temporary-password
 * rule, which they could otherwise use to lock the plant's own logins out. Every other setting is theirs to change.
 */
export function supportMayWrite(key: string, before: unknown, value: unknown): boolean {
  if (key === 'ai.monthlyCapUsd') return false;
  if (key === 'features') return enforcesPasswordChange(before) === enforcesPasswordChange(value);
  return true;
}

export function writableSetting(key: string): WritableSetting | undefined {
  return Object.hasOwn(WRITABLE, key) ? WRITABLE[key] : undefined;
}
