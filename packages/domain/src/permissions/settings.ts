import type { ActorContext } from '../types.js';
import { has } from './capabilities.js';

export function canSettingsLists(ctx: ActorContext): boolean {
  return has(ctx, 'settings.lists');
}

/** The admin on a personal login: an admin action in the audit must name a person, which a shared phone cannot. */
export function canSettingsPeople(ctx: ActorContext): boolean {
  return has(ctx, 'people.manage') && !ctx.shared;
}

/**
 * Fill the company's setup lists (ADR 0365): the admin, or a "Setup only" login made for the person who sets the company
 * up. Never on a shared login, so each load names one person. Logins and access stay `canSettingsPeople`'s.
 */
export function canSetupFill(ctx: ActorContext): boolean {
  return (has(ctx, 'setup.fill') || has(ctx, 'people.manage')) && !ctx.shared;
}

export function canSettingsSla(ctx: ActorContext): boolean {
  return has(ctx, 'settings.sla');
}

/** AI consent and monthly spending cap (D22): the admin alone, not the head. */
export function canSettingsAi(ctx: ActorContext): boolean {
  return has(ctx, 'ai.settings');
}

/**
 * Approve, see and end our own staff's access to this customer (D29): the admin on a personal login, so the
 * approval names one person.
 */
export function canManageSupportAccess(ctx: ActorContext): boolean {
  return has(ctx, 'people.support_access') && !ctx.shared;
}

/**
 * The access map (ADR 0130): who holds which capability. On a personal login, so every change names a person.
 */
export function canManageAccess(ctx: ActorContext): boolean {
  return has(ctx, 'people.access_map') && !ctx.shared;
}

/** The audit trail (LOCK): the admin and the head read it; the board, the desk and the floor do not. */
export function canReadAudit(ctx: ActorContext): boolean {
  return has(ctx, 'audit.read');
}

/**
 * Failed background jobs, and retrying one (DATA-MAP section 4): the admin and the head, as for the rest of
 * Settings (owner ruling, 19 Nov), on a personal login, so the audit names a person.
 */
export function canSeeFailedJobs(ctx: ActorContext): boolean {
  return has(ctx, 'settings.failed_jobs') && !ctx.shared;
}

/** Only the admin exports the trail (LOCK: "admin and head read, only admin exports"). */
export function canExportAudit(ctx: ActorContext): boolean {
  return has(ctx, 'audit.export');
}

/**
 * What the plant's "Setup only" role holds (ADR 0365): filling the setup lists, and the emergency button every login
 * has. It makes no logins and changes nobody's access.
 */
export const SETUP_ONLY_CAPABILITIES = ['setup.fill', 'emergency.raise'] as const;

/** A login that holds setup filling and nothing beyond the "Setup only" role: it opens on the setup sheet. */
export function isSetupOnly(grants: readonly string[] | null | undefined): boolean {
  const only: readonly string[] = SETUP_ONLY_CAPABILITIES;
  return Boolean(grants?.includes('setup.fill') && grants.every((key) => only.includes(key)));
}
