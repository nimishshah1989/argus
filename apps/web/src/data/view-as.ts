import { VIEW_AS_HEADER } from '@uptimo/shared/access';

/**
 * "See the app as a role" (ADR 0130): the role's key is kept for this tab only and sent with every request, so the
 * server answers as that role and refuses every change. Closing the tab ends it.
 */
const KEY = 'uptimo.viewAs';

export function viewingAs(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Start or stop (null), then load the app again so every screen is read as that role. */
export function setViewingAs(roleKey: string | null, to = '/'): void {
  try {
    if (roleKey) window.sessionStorage.setItem(KEY, roleKey);
    else window.sessionStorage.removeItem(KEY);
  } catch {
    return;
  }
  window.location.assign(to);
}

/** The header for the request about to be sent; nothing while not looking as a role. */
export function viewAsHeader(): Record<string, string> {
  const role = viewingAs();
  return role ? { [VIEW_AS_HEADER]: role } : {};
}
