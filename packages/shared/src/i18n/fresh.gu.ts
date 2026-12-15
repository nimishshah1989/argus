import { gujarati } from './blank.js';
import { freshEn } from './fresh.en.js';

/** The freshness stamp in Gujarati: blank until the next sweep, so English shows (D7). */
export const freshGu = gujarati(freshEn, {});
