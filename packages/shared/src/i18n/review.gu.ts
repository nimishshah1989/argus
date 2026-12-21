import { gujarati } from './blank.js';
import { reviewEn } from './review.en.js';

/** Bhaven's review words in Gujarati: blank until the next sweep, so English shows (D7). */
export const reviewGu = gujarati(reviewEn, {
  'review.park.title': 'પછી માટે રાખેલું',
  'review.park.question': 'મુખ્ય સ્ક્રીન પરથી હટાવેલું, જેમ હતું તેમ રાખેલું',
  'review.settings.group.plant': 'પ્લાન્ટ',
  'review.settings.group.upkeep': 'જાળવણી',
  'review.settings.group.people': 'લોકો અને પ્રવેશ',
  'review.settings.group.words': 'યાદીઓ અને શબ્દો',
  'review.settings.group.records': 'રેકોર્ડ અને સિસ્ટમ',
});
