import { blank } from './blank.js';
import { dashboardScreenEn } from './dashboard-screen.en.js';

/**
 * The dashboard screen in Gujarati: blank until the next sweep, so English shows (a new namespace may stay blank).
 * The tab's name is the one exception, because every menu entry carries both languages; it waits for a native check.
 */
export const dashboardScreenGu = { ...blank(dashboardScreenEn), 'dsh.tab': 'મારું ડેશબોર્ડ' };
