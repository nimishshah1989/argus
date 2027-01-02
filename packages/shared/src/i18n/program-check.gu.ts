import { gujarati } from './blank.js';
import { programCheckEn } from './program-check.en.js';

/** Main words only, machine translated; the rest shows in English until a native read (engineers' page, ADR 0491). */
export const programCheckGu = gujarati(programCheckEn, {
  'program.program': 'પ્રોગ્રામ',
  'program.check': 'પ્રોગ્રામ તપાસો',
  'program.again': 'ફરી તપાસો',
  'program.machine': 'મશીન',
  'program.tools': 'ટૂલ',
  'program.result': 'પરિણામ',
  'program.errors': 'ભૂલો',
  'program.stops': 'રોકાણ',
  'program.notKnown': 'ખબર નથી',
});
