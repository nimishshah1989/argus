import { capacityEn } from './capacity.en.js';
import { gujarati } from './blank.js';

// The menu tab is translated (the rail shows every entry in Gujarati); the rest falls back to English until a sweep.
export const capacityGu = gujarati(capacityEn, { 'capacity.tab': 'કદ પ્રમાણે ક્ષમતા' });
