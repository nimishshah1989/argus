import { gujarati } from './blank.js';
import { reviewExplorerEn } from './review-explorer.en.js';

/** The Breakdown explorer's second row in Gujarati: the tab words now, the rest at the next sweep (D7). */
export const reviewExplorerGu = gujarati(reviewExplorerEn, {
  'review.explorer.row': '{{tab}} માંનાં પાનાં',
  'review.explorer.item.bdPm': 'BD % અને PM વહેંચણી',
  'review.explorer.item.category': 'કેટેગરી વિશ્લેષણ',
  'review.explorer.item.cell': 'સેલ વિશ્લેષણ',
  'review.explorer.item.mttr': 'MTTR અને MTBF',
  'review.explorer.item.age': 'ઉંમર વિશ્લેષણ',
  'review.explorer.item.bottleneck': 'અવરોધ વિશ્લેષણ',
  'review.explorer.item.forecast': 'આગાહી લેબ',
  'review.explorer.item.money': 'પૈસાની વાત',
  'review.explorer.item.oem': 'ઓઈએમ વિશ્લેષણ',
  'review.explorer.item.shift': 'શિફ્ટ KPI',
  'review.explorer.oldTitle': '{{page}}, જૂના સૉફ્ટવેર મુજબ',
  'review.explorer.bubbleSub':
    'દરેક ટપકું એક મશીન છે: ઉપર એટલે વધુ બ્રેકડાઉન, જમણે એટલે વધુ બંધ કલાક, મોટું એટલે લાંબું સરેરાશ સમારકામ. આ મશીન રજિસ્ટરનો ચાર્ટ છે, તેથી ઉપર પસંદ કરેલાં વર્ષો તેને બદલતાં નથી.',
});
