import { gujarati } from './blank.js';
import { analyticsV2MachinesEn } from './analytics-v2-machines.en.js';

/** The v2 Machines section: the same keys, empty until the plant's Gujarati arrives; blank falls back to English (D7). */
export const analyticsV2MachinesGu = gujarati(analyticsV2MachinesEn, {
  'v2m.dest.rows': '{{card}}: {{figure}} પાછળની હરોળ બતાવો',
  'v2m.dest.chartRows': 'હરોળ બતાવો',
  'v2m.dest.open': '{{page}} ખોલો',
  'v2m.rows.col.connectedKva': 'કનેક્ટેડ KVA',
  'v2m.rows.col.runningKva': 'ચાલુ KVA',
  'v2m.oem.empty':
    'કોઈ મશીન 300 દિવસથી ઓછું જૂનું નથી, અથવા હજી કોઈ નવા મશીન પર બ્રેકડાઉન નોંધાયું નથી.',
  'v2m.oem.cause.title': 'કારણ નક્કી કરો',
  'v2m.oem.cause.sub':
    'નવા મશીન પરનું આ બ્રેકડાઉન કોની બાજુનું છે. ફરી સેવ કરવાથી જૂનું બદલાઈ જાય છે.',
  'v2m.oem.cause.field': 'કારણ',
  'v2m.oem.cause.oem': 'ઓઈએમ / બનાવટની ખામી',
  'v2m.oem.cause.install': 'ઇન્સ્ટોલેશન / કમિશનિંગ',
  'v2m.oem.cause.ours': 'આપણી બાજુ',
  'v2m.oem.cause.none': 'નક્કી નથી',
  'v2m.oem.cause.save': 'કારણ સેવ કરો',
  'v2m.oem.cause.back': 'રદ કરો',
  'v2m.oem.cause.saved': 'કારણ સેવ થયું. આંકડા થોડી વારમાં અપડેટ થશે.',
  'v2m.oem.cause.refused': 'કારણ સેવ ન થઈ શક્યું. ફરી પ્રયાસ કરો.',
  'v2m.oem.cause.undecided': '{{total}} માંથી {{n}} બ્રેકડાઉનનું કારણ હજી નક્કી થયું નથી.',
  'v2m.oem.why':
    'નવું મશીન એટલે 300 દિવસથી ઓછું જૂનું અને વોરંટીમાં હોય તે. કોઈ વ્યક્તિ નક્કી ન કરે ત્યાં સુધી બ્રેકડાઉનનું કારણ ‘નક્કી નથી’ જ રહે છે.',
  'v2m.refused': 'તમારા લૉગિનથી આ પાનું ખુલી શકતું નથી. મેન્ટેનન્સ હેડ પાસે પરવાનગી માગો.',
});
