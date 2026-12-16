import { gujarati } from './blank.js';
import { emergencyEn } from './emergency.en.js';

/** The menu word now; the rest waits for the translation sweep (the floor words already carry Gujarati, `tri.*`). */
export const emergencyGu = gujarati(emergencyEn, { 'ashell.tab.emergencies': 'કટોકટી' });
