import { gujarati } from './blank.js';
import { logPulseEn } from './log-pulse.en.js';

/** The Breakdown log's pulse words in Gujarati: blank until the next sweep, so English shows (D7). */
export const logPulseGu = gujarati(logPulseEn, {});
