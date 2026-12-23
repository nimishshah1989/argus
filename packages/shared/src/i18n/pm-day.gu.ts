import { pmDayEn } from './pm-day.en.js';
import { gujarati } from './blank.js';

// English until a sweep: Gujarati is switched off for every company (ADR 0036).
export const pmDayGu = gujarati(pmDayEn, {});
