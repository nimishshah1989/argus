import { pmRequestsEn } from './pm-requests.en.js';
import { gujarati } from './blank.js';

// The Floor's tab is translated; the rest falls back to English until a sweep.
export const pmRequestsGu = gujarati(pmRequestsEn, { 'pmreq.upcoming': 'આવનાર પીએમ' });
