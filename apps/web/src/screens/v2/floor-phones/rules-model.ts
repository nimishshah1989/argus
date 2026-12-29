import type { FloorRules } from '@uptimo/shared';

/** The roles an alert can go to: built-in ones by name, a plant-made one by its id (what the server reads). */
export interface RoleChoice {
  key: string;
  label: string;
}

export const ALERT_BUILT_IN = ['supervisor', 'head', 'plant_head', 'admin'] as const;

export interface MapRole {
  key: string;
  id: string | null;
  name: string | null;
  system: boolean;
}

export function roleChoices(
  map: readonly MapRole[] | undefined,
  builtInLabel: (key: string) => string,
): RoleChoice[] {
  const builtIn = ALERT_BUILT_IN.map((key) => ({ key, label: builtInLabel(key) }));
  const made = (map ?? [])
    .filter((r) => !r.system && r.id)
    .map((r) => ({ key: r.id!, label: r.name ?? r.key }));
  return [...builtIn, ...made];
}

/** A Play Store link or a bare package name as the package name the phone matches; null when it is neither. */
export function packageOf(input: string): string | null {
  const text = input.trim();
  let id = text;
  try {
    const url = new URL(text);
    id = url.searchParams.get('id') ?? '';
  } catch {
    // Not a link: the text itself should be the package name.
  }
  return /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(id) ? id : null;
}

/** A web address as the host the Uptimo window may open; null when it is not one. */
export function hostOf(input: string): string | null {
  const text = input.trim().toLowerCase();
  let host: string;
  try {
    host = new URL(text.includes('://') ? text : `https://${text}`).hostname;
  } catch {
    return null;
  }
  return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host) ? host : null;
}

export const addOnce = (list: readonly string[], item: string) =>
  list.includes(item) ? [...list] : [...list, item];
export const without = (list: readonly string[], item: string) => list.filter((x) => x !== item);

export type Flag =
  'allowSms' | 'cameraInUptimo' | 'autoPhoneArea' | 'alertLeftWithoutCode' | 'alertProtectionOff';
export type RulesEdit = { rules: FloorRules; set: (patch: Partial<FloorRules>) => void };
