/**
 * Settings' "Back" (29 Dec 2026): Settings has its own menu in the app menu's place, so its top link returns to the
 * last page outside Settings. Severity and SLA (`/desk/settings`) is listed in the Settings menu, so it counts as in.
 */
const KEY = 'uptimo.settings.back';

export const inSettings = (path: string) =>
  path === '/settings' || path.startsWith('/settings/') || path.startsWith('/desk/settings');

/** Called on every page change: keeps the latest address outside Settings for this tab. */
export function rememberOutside(path: string): void {
  if (inSettings(path)) return;
  try {
    sessionStorage.setItem(KEY, path);
  } catch {
    // a private window: Back opens Today
  }
}

/** Where Back goes: the last page outside Settings in this tab, else Today. */
export function backTo(): string {
  try {
    return sessionStorage.getItem(KEY) ?? '/';
  } catch {
    return '/';
  }
}
