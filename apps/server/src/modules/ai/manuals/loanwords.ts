/**
 * Shop-floor words that mechanics write in Gujarati or Hindi letters (or Hinglish) while the manual prints them in
 * English: "સ્પિન્ડલ ઓઇલ લેવલ ઓછું" is "spindle oil level low". Word search reads Latin letters only, so without this
 * a Gujarati or Hindi question is found by meaning alone, which ranks close rows alike (ADR 0474). The English words
 * are put before the question for word search and for the plant's word pairs; the question itself is not changed.
 */

/** English word, then how it is written in Gujarati and Devanagari letters, and in Hinglish where it differs. */
const WORDS: readonly (readonly [string, readonly string[]])[] = [
  ['spindle', ['સ્પિન્ડલ', 'સ્પીન્ડલ', 'સ્પિંડલ', 'સ્પીંડલ', 'स्पिंडल', 'स्पिन्डल', 'स्पींडल']],
  ['oil', ['ઓઇલ', 'ઓઈલ', 'તેલ', 'ऑयल', 'ऑइल', 'आयल', 'ओयल', 'तेल', 'tel']],
  ['level', ['લેવલ', 'लेवल']],
  ['low', ['ઓછું', 'ઓછુ', 'ઓછો', 'ઓછી', 'कम']],
  ['high', ['વધારે', 'વધુ', 'ज्यादा', 'ज़्यादा', 'jyada', 'zyada']],
  ['pressure', ['પ્રેશર', 'પ્રેસર', 'દબાણ', 'प्रेशर', 'प्रेसर', 'दबाव']],
  ['air', ['એર', 'એયર', 'હવા', 'एयर', 'हवा']],
  ['servo', ['સર્વો', 'सर्वो']],
  ['axis', ['એક્સિસ', 'ધરી', 'एक्सिस', 'ऐक्सिस', 'अक्ष']],
  ['alarm', ['એલાર્મ', 'અલાર્મ', 'अलार्म', 'अलारम']],
  ['motor', ['મોટર', 'मोटर']],
  ['pump', ['પંપ', 'पंप', 'पम्प']],
  ['coolant', ['કૂલન્ટ', 'કુલન્ટ', 'કૂલેન્ટ', 'कूलेंट', 'कूलन्ट', 'कुलेंट']],
  ['tool', ['ટૂલ', 'ટુલ', 'टूल']],
  ['magazine', ['મેગેઝિન', 'મેગેઝીન', 'मैगजीन', 'मैगज़ीन', 'मेगज़ीन']],
  ['pallet', ['પેલેટ', 'પૅલેટ', 'पैलेट', 'पेलेट']],
  ['changer', ['ચેન્જર', 'चेंजर']],
  ['arm', ['આર્મ', 'आर्म']],
  ['door', ['ડોર', 'દરવાજો', 'डोर', 'दरवाजा']],
  ['clamp', ['ક્લેમ્પ', 'क्लैंप', 'क्लैम्प', 'क्लेम्प']],
  ['unclamp', ['અનક્લેમ્પ', 'अनक्लैंप', 'अनक्लैम्प']],
  ['sensor', ['સેન્સર', 'सेंसर', 'सेन्सर']],
  ['switch', ['સ્વિચ', 'स्विच']],
  ['hydraulic', ['હાઇડ્રોલિક', 'હાઈડ્રોલિક', 'हाइड्रोलिक']],
  ['lubricant', ['લ્યુબ', 'લુબ્રિકન્ટ', 'ल्यूब', 'लुब्रिकेंट']],
  ['temperature', ['ટેમ્પરેચર', 'તાપમાન', 'टेम्परेचर', 'तापमान']],
  ['chip', ['ચિપ', 'चिप']],
  ['conveyor', ['કન્વેયર', 'कन्वेयर']],
  ['filter', ['ફિલ્ટર', 'फिल्टर']],
  ['tank', ['ટાંકી', 'ટેન્ક', 'टंकी', 'टैंक']],
  ['ready', ['રેડી', 'रेडी']],
  ['error', ['એરર', 'एरर']],
  ['battery', ['બેટરી', 'बैटरी']],
  ['encoder', ['એન્કોડર', 'एनकोडर', 'एन्कोडर']],
  ['brake', ['બ્રેક', 'ब्रेक']],
  ['overload', ['ઓવરલોડ', 'ओवरलोड']],
  ['noise', ['અવાજ', 'आवाज', 'आवाज़', 'awaz', 'awaaz']],
  ['vibration', ['વાઇબ્રેશન', 'वाइब्रेशन']],
  ['leak', ['લીક', 'लीक']],
];

const BY_SPELLING = new Map<string, string>(
  WORDS.flatMap(([english, spellings]) =>
    spellings.map((s) => [s.normalize('NFC'), english] as const),
  ),
);
/** Gujarati endings written onto the word ("સ્પિન્ડલનું", "ટાંકીમાં"); any other longer word is a different word. */
const ENDINGS = ['નું', 'ની', 'નો', 'ના', 'નાં', 'માં', 'થી', 'ને'];

const englishOf = (token: string): string | undefined => {
  const whole = BY_SPELLING.get(token);
  if (whole !== undefined) return whole;
  const ending = ENDINGS.find(
    (e) => token.endsWith(e) && BY_SPELLING.has(token.slice(0, -e.length)),
  );
  return ending === undefined ? undefined : BY_SPELLING.get(token.slice(0, -ending.length));
};

/** The English shop-floor words a question writes in Gujarati, Devanagari or Hinglish, each once, in order. */
export function loanwordsIn(text: string): string[] {
  const found: string[] = [];
  for (const token of text
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)) {
    if (token === '') continue;
    const english = englishOf(token);
    if (english !== undefined && !found.includes(english)) found.push(english);
  }
  return found;
}

/** The question with its shop-floor words added in English, or the question itself when it has none. */
export function withLoanwords(text: string): string {
  const words = loanwordsIn(text);
  return words.length === 0 ? text : `${words.join(' ')} ${text}`;
}
