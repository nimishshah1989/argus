import { EMERGENCY_GUJARATI } from '@uptimo/shared';

/**
 * A new company's settings with the emergency screens' Gujarati line on or off (Nimish, 30 Dec: Hindi first, a
 * regional language on request). On leaves the settings exactly as Cosmos's; off adds `emergencyGujarati: false` to
 * `features` and changes nothing else.
 */
export function withEmergencyLine(
  settings: Array<[string, unknown]>,
  gujarati: boolean,
): Array<[string, unknown]> {
  if (gujarati) return settings;
  return settings.map(([key, value]): [string, unknown] =>
    key === 'features'
      ? [key, { ...(value as Record<string, boolean>), [EMERGENCY_GUJARATI]: false }]
      : [key, value],
  );
}
