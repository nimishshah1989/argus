import { faultCodesEn } from './fault-codes.en.js';
import { gujarati } from './blank.js';

// The card's own words are translated; the code names fall back to English until the plant has checked the lists.
export const faultCodesGu = gujarati(faultCodesEn, {
  'faultCodes.title': 'ભાગ અને ખામી',
  'faultCodes.sub': 'તમારા શબ્દો પરથી ભર્યું છે. દરેક તપાસો અને ખોટું હોય તો બદલો.',
  'faultCodes.label.system': 'મશીનમાં ક્યાં',
  'faultCodes.label.part': 'ભાગ',
  'faultCodes.label.fault': 'શું ખોટું થયું',
  'faultCodes.label.cause': 'કેમ થયું',
  'faultCodes.pick': 'એક પસંદ કરો',
  'faultCodes.suggested': 'તમારા શબ્દો પરથી',
  'faultCodes.all': 'બધા',
  'faultCodes.confirm': 'બરાબર છે',
  'faultCodes.confirmed': 'તમે તપાસ્યું',
  'faultCodes.state.checked': 'વ્યક્તિએ તપાસ્યું',
  'faultCodes.state.sure': 'એપને ખાતરી છે',
  'faultCodes.state.suggestion': 'સૂચન, તપાસો',
  'faultCodes.state.blank': 'ખાલી',
});
