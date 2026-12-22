import { gujarati } from './blank.js';
import { speakEn } from './speak.en.js';

export const speakGu = gujarati(speakEn, {
  'speak.open': 'બોલો',
  'speak.keyboardHint':
    'માઇક ચાલતું નથી? ઉપરના ખાનામાં ટેપ કરો, પછી કીબોર્ડ પરનું નાનું માઇક દબાવીને બોલો.',
  'speak.title': 'બોલો: {{field}}',
  'speak.change': '{{language}}માં સાંભળે છે. બદલો',
  'speak.usePlant': 'પ્લાન્ટની ભાષા વાપરો',
  'speak.plantLanguage': 'માઇક્રોફોનની ભાષા',
  'speak.plantLanguage.help':
    'ફ્લોર પર માઇક્રોફોન જે ભાષામાં સાંભળે છે. દરેક વ્યક્તિ પોતાની ભાષા પસંદ કરી શકે છે.',
  'speak.lead':
    '"બોલવાનું શરૂ કરો" દબાવીને બોલો, અથવા લખો. જે સંભળાયું તે તપાસો, સુધારો, પછી "બરાબર છે" દબાવો.',
  'speak.language': 'ભાષા',
  'speak.lang.gu-IN': 'ગુજરાતી',
  'speak.lang.hi-IN': 'હિન્દી',
  'speak.lang.en-IN': 'અંગ્રેજી',
  'speak.said': '૧. તમે જે બોલ્યા ({{language}})',
  'speak.saidPlaceholder': 'તમે જે બોલશો તે અહીં દેખાશે. તમે લખી કે સુધારી પણ શકો છો.',
  'speak.start': 'બોલવાનું શરૂ કરો',
  'speak.stop': 'બંધ કરો',
  'speak.fresh': 'ફરીથી શરૂ કરો',
  'speak.english': '૨. ઓફિસ માટે અંગ્રેજી',
  'speak.use': 'બરાબર છે, વાપરો',
  'speak.cancel': 'રદ કરો',
  'speak.terms': 'મળેલા શબ્દો: {{terms}}',
  'speak.via.rules': 'શબ્દયાદી પરથી બનાવ્યું. અંગ્રેજી વાંચતા હો તો અહીં સુધારો; નહીં તો રહેવા દો.',
  'speak.via.ai':
    'મેન્ટેનન્સ ઓફિસ માટે અનુવાદ કર્યો. અંગ્રેજી વાંચતા હો તો અહીં સુધારો; નહીં તો રહેવા દો.',
  'speak.status.starting': 'માઇક શરૂ થાય છે. બ્રાઉઝર પૂછે તો મંજૂરી આપો.',
  'speak.status.listening': 'સાંભળે છે. હવે બોલો.',
  'speak.status.stopped': 'બંધ કર્યું. જે સંભળાયું તે તપાસો.',
  'speak.status.converting': 'વાંચે છે.',
  'speak.status.unsupported':
    'આ બ્રાઉઝરમાં અવાજથી લખી શકાતું નથી. અહીં લખો, અથવા કીબોર્ડ પરનું નાનું માઇક દબાવીને {{language}} પસંદ કરો.',
  'speak.status.blocked':
    'માઇક બંધ કરેલું છે. સરનામાની બાજુના તાળા પર ટેપ કરો, માઇક્રોફોનને મંજૂરી આપો, પેજ ફરી ખોલો અને ફરી પ્રયત્ન કરો.',
  'speak.status.noSpeech': 'કંઈ સંભળાયું નહીં. ફરી બોલો.',
  'speak.status.network': 'ઇન્ટરનેટ નથી, અથવા અવાજની સેવા સુધી પહોંચી શકાયું નહીં. તમે લખી શકો છો.',
  'speak.status.noLanguage':
    'અહીં {{language}} અવાજ ઉપલબ્ધ નથી. કીબોર્ડનું માઇક વાપરો અને {{language}} પસંદ કરો.',
  'speak.status.noMic': 'આ ફોનમાં માઇક્રોફોન મળ્યું નથી.',
  'speak.status.failed': 'તે થઈ શક્યું નહીં. તમે લખી શકો છો, અથવા ફરી પ્રયત્ન કરો.',
  'speak.status.reading': 'તમારી વૉઇસ નોટ મોકલીને વાંચે છે.',
  'speak.status.noteFailed': 'વૉઇસ નોટ વાંચી શકાઈ નહીં. બોલવાનું શરૂ કરો દબાવો અને ફરી બોલો.',
  'speak.status.notePhone':
    'અવાજ સેવા જવાબ આપતી નથી. હવે આ ફોનનું પોતાનું વૉઇસ ટાઇપિંગ વપરાશે: શબ્દો ધ્યાનથી તપાસો.',
  'speak.status.nothing': 'હજી વાપરવા જેવું કંઈ નથી. પહેલાં બોલો અથવા લખો.',
  'speak.report': 'તમારી ફરિયાદ બોલો',
  'speak.report.field': 'તમારી ફરિયાદ',
  'speak.report.hint': 'મશીન કયું છે, બંધ છે કે ચાલુ, અને શું તકલીફ છે તે બોલો.',
  'speak.report.noMachine':
    'કયું મશીન છે તે સમજાયું નહીં. નીચેથી પસંદ કરો; તમારા શબ્દો છેલ્લા પગલા માટે રાખ્યા છે.',
});
