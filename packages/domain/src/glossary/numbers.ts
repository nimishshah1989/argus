import { wordKey } from './normalise.js';

/**
 * Number words as the floor says them, for reading a machine number out of a voice note ("वीसी बाईस", "ટીસી તેર",
 * "VC twenty two"). Written here in their own script and keyed by `wordKey`, so the same table reads Devanagari,
 * Gujarati and the English-letter forms a recogniser gives back. Only read right after a machine's letters, so
 * words that are also ordinary words ("બે", "do", "bar") never turn into numbers anywhere else.
 *
 * The Gujarati and Hindi lists below were written from standard usage, not checked by a native speaker on the
 * floor; a word heard differently is added here as one more spelling.
 */
const HINDI = `एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस
इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस
अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन
तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर
इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी
छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे`;

const GUJARATI = `એક બે ત્રણ ચાર પાંચ છ સાત આઠ નવ દસ અગિયાર બાર તેર ચૌદ પંદર સોળ સત્તર અઢાર ઓગણીસ વીસ
એકવીસ બાવીસ ત્રેવીસ ચોવીસ પચ્ચીસ છવ્વીસ સત્તાવીસ અઠ્ઠાવીસ ઓગણત્રીસ ત્રીસ એકત્રીસ બત્રીસ તેત્રીસ ચોત્રીસ પાંત્રીસ
છત્રીસ સાડત્રીસ આડત્રીસ ઓગણચાલીસ ચાલીસ એકતાલીસ બેતાલીસ ત્રેતાલીસ ચુંમાલીસ પિસ્તાલીસ છેતાલીસ સુડતાલીસ અડતાલીસ
ઓગણપચાસ પચાસ એકાવન બાવન ત્રેપન ચોપન પંચાવન છપ્પન સત્તાવન અઠ્ઠાવન ઓગણસાઠ સાઠ એકસઠ બાસઠ ત્રેસઠ ચોસઠ પાંસઠ
છાસઠ સડસઠ અડસઠ ઓગણસિત્તેર સિત્તેર એકોતેર બોતેર તોતેર ચુમોતેર પંચોતેર છોતેર સિત્યોતેર ઇઠ્યોતેર ઓગણએંસી એંસી
એક્યાસી બ્યાસી ત્યાસી ચોર્યાસી પંચાસી છ્યાસી સિત્યાસી ઇઠ્યાસી નેવ્યાસી નેવું એકાણું બાણું ત્રાણું ચોરાણું પંચાણું
છન્નું સત્તાણું અઠ્ઠાણું નવ્વાણું`;

/** Other spellings a speaker or recogniser uses for the same number. */
const VARIANTS: Readonly<Record<number, string>> = {
  5: 'पाँच',
  6: 'छः छे छ',
  9: 'नव',
  17: 'सतरह',
  22: 'बाइस',
  23: 'तेइस',
  27: 'सत्ताइस',
  28: 'अठ्ठाईस अठाईस',
  38: 'अडतीस',
  44: 'चौवालीस',
  48: 'अडतालीस',
};

/** English number words, in English letters and as the recogniser writes them in either script. */
const ENGLISH_UNITS = [
  ['one', 'वन', 'વન'],
  ['two', 'टू', 'ટુ', 'ટૂ'],
  ['three', 'थ्री', 'થ્રી'],
  ['four', 'फोर', 'फ़ोर', 'ફોર'],
  ['five', 'फाइव', 'फ़ाइव', 'ફાઇવ'],
  ['six', 'सिक्स', 'સિક્સ'],
  ['seven', 'सेवन', 'સેવન'],
  ['eight', 'एट', 'એઇટ', 'એટ'],
  ['nine', 'नाइन', 'નાઇન'],
] as const;
const ENGLISH_TEENS = [
  ['ten', 'टेन', 'ટેન'],
  ['eleven', 'इलेवन', 'ઇલેવન'],
  ['twelve', 'ट्वेल्व', 'ટ્વેલ્વ'],
  ['thirteen', 'थर्टीन', 'થર્ટીન'],
  ['fourteen', 'फोर्टीन', 'ફોર્ટીન'],
  ['fifteen', 'फिफ्टीन', 'ફિફ્ટીન'],
  ['sixteen', 'सिक्सटीन', 'સિક્સટીન'],
  ['seventeen', 'सेवनटीन', 'સેવનટીન'],
  ['eighteen', 'एटीन', 'એઇટીન'],
  ['nineteen', 'नाइनटीन', 'નાઇનટીન'],
] as const;
const ENGLISH_ZERO = ['zero', 'ज़ीरो', 'जीरो', 'ઝીરો', 'જીરો'] as const;
const ENGLISH_TENS: readonly (readonly [number, ...string[]])[] = [
  [20, 'twenty', 'ट्वेंटी', 'ટ્વેન્ટી'],
  [30, 'thirty', 'थर्टी', 'થર્ટી'],
  [40, 'forty', 'फोर्टी', 'ફોર્ટી'],
  [50, 'fifty', 'फिफ्टी', 'ફિફ્ટી'],
  [60, 'sixty', 'सिक्सटी', 'સિક્સટી'],
  [70, 'seventy', 'सेवेंटी', 'સેવન્ટી'],
  [80, 'eighty', 'एटी', 'એઇટી'],
  [90, 'ninety', 'नाइंटी', 'નાઇન્ટી'],
];

function words(list: string): string[] {
  return list.split(/\s+/).filter((w) => w !== '');
}

function build(): { whole: Map<string, number>; tens: Map<string, number> } {
  const whole = new Map<string, number>();
  const add = (word: string, n: number) => {
    const key = wordKey(word);
    if (!whole.has(key)) whole.set(key, n);
  };
  words(HINDI).forEach((w, i) => add(w, i + 1));
  words(GUJARATI).forEach((w, i) => add(w, i + 1));
  for (const [n, list] of Object.entries(VARIANTS)) for (const w of words(list)) add(w, Number(n));
  ENGLISH_UNITS.forEach((forms, i) => forms.forEach((w) => add(w, i + 1)));
  ENGLISH_TEENS.forEach((forms, i) => forms.forEach((w) => add(w, i + 10)));
  // "LT zero two": a code's leading zero, said in English and as either script writes it.
  for (const w of ENGLISH_ZERO) add(w, 0);
  const tens = new Map<string, number>();
  for (const [n, ...forms] of ENGLISH_TENS)
    for (const w of forms) {
      tens.set(wordKey(w), n);
      add(w, n);
    }
  return { whole, tens };
}

const TABLE = build();

/** The number a single spoken word stands for: digits of any script or a number word; null when it is neither. */
export function numberWord(word: string): number | null {
  const key = wordKey(word);
  if (/^\d{1,4}$/.test(key)) return Number(key);
  return TABLE.whole.get(key) ?? null;
}

/**
 * Reads one number from the start of a run of words ("ट्वेंटी टू", "टू टू", "बाईस", "22"). Returns the number and
 * how many words it took, or null. Two single digits in a row are read as one number, the way codes are spoken.
 */
export function readNumber(words: readonly string[]): { value: number; used: number } | null {
  const first = words[0];
  if (first === undefined) return null;
  const value = numberWord(first);
  if (value === null) return null;
  const next = words[1] === undefined ? null : numberWord(words[1]);
  const tens = TABLE.tens.get(wordKey(first));
  if (tens !== undefined && next !== null && next < 10) return { value: tens + next, used: 2 };
  if (value < 10 && next !== null && next < 10 && /^\D/.test(wordKey(first)))
    return { value: value * 10 + next, used: 2 };
  return { value, used: 1 };
}
