/**
 * The emergency screens' regional line (Nimish, 30 Dec: Hindi first, a regional language on request).
 * The floor words always carry English and Hindi. Gujarati is the third line unless the company's `features`
 * setting has `emergencyGujarati: false`, so every company that never set it (Cosmos, Resource) keeps all three.
 * The demo and new companies that did not ask for Gujarati are written with it off. Only the words change:
 * sound, alerts and who is called are the same either way.
 */
export const EMERGENCY_GUJARATI = 'emergencyGujarati';

/** The floor words shown on the emergency screens, each with a three-line and a two-line form. */
export const EMERGENCY_WORDS = [
  'title',
  'hold',
  'cancel',
  'sent',
  'notSent',
  'going',
  'fire',
  'medical',
  'gas',
  'other',
  'mistake',
] as const;
export type EmergencyWord = (typeof EMERGENCY_WORDS)[number];

/** Whether the company's emergency screens show the Gujarati line: on unless switched off. */
export function emergencyShowsGujarati(features: Record<string, boolean> | undefined): boolean {
  return features?.[EMERGENCY_GUJARATI] !== false;
}

/** The catalogue key of a floor word: English, Hindi and Gujarati, or English and Hindi alone. */
export function emergencyWordKey(
  word: EmergencyWord,
  gujarati: boolean,
): `emergency.${'tri' | 'duo'}.${EmergencyWord}` {
  return `emergency.${gujarati ? 'tri' : 'duo'}.${word}`;
}
