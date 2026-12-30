import { feedbackEn } from './feedback.en.js';
import { gujarati } from './blank.js';

// The menu row and the page title are translated; the rest falls back to English until a sweep.
export const feedbackGu = gujarati(feedbackEn, {
  'feedback.menu': 'એપ વિશે સમસ્યા કે વિચાર',
  'feedback.title': 'એપ વિશે સમસ્યા કે વિચાર',
});
