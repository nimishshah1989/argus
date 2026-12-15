import { gujarati } from './blank.js';
import { workFlowEn } from './work-flow.en.js';

/** The Work Flow page in Gujarati: the menu tab and title now, the rest blank until the next sweep, so English shows (D7). */
export const workFlowGu = gujarati(workFlowEn, {
  'wflow.tab': 'કામનો પ્રવાહ',
  'wflow.title': 'કામનો પ્રવાહ',
});
