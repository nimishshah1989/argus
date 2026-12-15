import { has, type Capability, type Role } from '@uptimo/domain';

/**
 * What the signed-in login holds (ADR 0130), as the server last said in `/auth/me`. The menu and every "may I see
 * this" question on a screen read it through `holds`, so a role the plant changed or made sees what it actually
 * holds and not what the built-in role it works like would. Null until `/auth/me` has answered, and for a server
 * that sends no grants: the role's built-in rules then apply. The server still decides; this only keeps the screen
 * from offering what it would refuse.
 */
let grants: readonly string[] | null = null;

/** Called with every `/auth/me` reply. */
export function rememberViewer(reply: unknown): void {
  const held = (reply as { user?: { grants?: unknown } } | null)?.user?.grants;
  grants = Array.isArray(held) ? (held as string[]) : null;
}

/** Signing out: the next login starts from its own answer. */
export function forgetViewer(): void {
  grants = null;
}

/** Whether the signed-in login, whose role this is, holds a capability. False while the role is not known yet. */
export function holds(role: string | undefined, capability: Capability): boolean {
  return role !== undefined && has({ role: role as Role, grants }, capability);
}

/** Holds at least one of them: for a menu entry that opens several pages. */
export function holdsAny(role: string | undefined, capabilities: readonly Capability[]): boolean {
  return capabilities.some((capability) => holds(role, capability));
}
