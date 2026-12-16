import { wordKey } from './normalise.js';

/**
 * English letter names as they are spoken and written back in Devanagari or Gujarati ("वीसी" for VC, "એચએમસી" for
 * HMC), so a machine's letters can be read from a voice note. Keyed by `wordKey`, which reads both scripts into the
 * same English letters. A recogniser may also give the letters themselves ("VC", "v c"); those pass as they are.
 */
const NAMES: Readonly<Record<string, string>> = {
  A: 'ए એ',
  B: 'बी બી',
  C: 'सी સી',
  D: 'डी ડી',
  E: 'ई ઈ ઇ',
  F: 'एफ એફ',
  G: 'जी જી',
  H: 'एच એચ',
  I: 'आई આઈ',
  J: 'जे જે',
  K: 'के કે',
  L: 'एल એલ',
  M: 'एम એમ',
  N: 'एन એન',
  O: 'ओ ઓ',
  P: 'पी પી',
  Q: 'क्यू ક્યૂ',
  R: 'आर આર',
  S: 'एस એસ',
  T: 'टी ટી',
  U: 'यू યુ',
  V: 'वी વી',
  W: 'डब्ल्यू ડબલ્યુ ડબ્લ્યુ',
  X: 'एक्स એક્સ',
  Y: 'वाई વાય',
  Z: 'जेड ઝેડ',
};

/** Spoken key of a letter name, and the extra form a joined word gives it ("echa" in "echaemasi"). */
function keysOf(): Map<string, string> {
  const map = new Map<string, string>();
  for (const [letter, list] of Object.entries(NAMES))
    for (const word of list.split(' ')) {
      const key = wordKey(word);
      map.set(key, letter);
      // Inside one written word a consonant-final name keeps its built-in "a" before the next name.
      if (/[^aeiou]$/.test(key)) map.set(`${key}a`, letter);
    }
  return map;
}

const KEYS = keysOf();
const LONGEST = Math.max(...[...KEYS.keys()].map((k) => k.length));

/**
 * The letters a spoken word spells, or null when it does not split wholly into letter names. "visi" (वीसी) is VC,
 * "echaemasi" (एचएमसी) is HMC, and a word already in English letters of up to four characters is itself.
 */
export function spokenLetters(word: string): string | null {
  if (/^[A-Za-z]{1,4}$/.test(word)) return word.toUpperCase();
  const key = wordKey(word);
  // best[i]: the letters for key[0..i), or null when that prefix does not split.
  const best: (string | null)[] = [''];
  for (let end = 1; end <= key.length; end++) {
    best[end] = null;
    for (let start = Math.max(0, end - LONGEST - 1); start < end; start++) {
      const head = best[start];
      const letter = KEYS.get(key.slice(start, end));
      if (head !== null && head !== undefined && letter !== undefined) {
        best[end] = head + letter;
        break;
      }
    }
  }
  return best[key.length] || null;
}
