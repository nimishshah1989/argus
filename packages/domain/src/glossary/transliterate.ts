/**
 * Gujarati and Devanagari script written out in English letters, by a fixed rule table. No service and no model:
 * the same input always gives the same output, so the glossary can match what a recogniser wrote in script.
 *
 * It is a plain phonetic reading for matching, not a scholarly romanisation: long and short vowels read alike
 * ("aa" and "a" are both "a"), and a consonant's built-in "a" is dropped at the end of a word ("મોટર" is "motar").
 * The two scripts share one layout in Unicode (Gujarati sits 0x180 above Devanagari), so one table serves both.
 */
const DEVANAGARI = 0x0900;
const GUJARATI = 0x0a80;
const BLOCK = 0x80;

const VOWELS: Readonly<Record<number, string>> = {
  0x05: 'a',
  0x06: 'a',
  0x07: 'i',
  0x08: 'i',
  0x09: 'u',
  0x0a: 'u',
  0x0b: 'ri',
  0x0d: 'e',
  0x0f: 'e',
  0x10: 'ai',
  0x11: 'o',
  0x13: 'o',
  0x14: 'au',
};
const CONSONANTS: Readonly<Record<number, string>> = {
  0x15: 'k',
  0x16: 'kh',
  0x17: 'g',
  0x18: 'gh',
  0x19: 'ng',
  0x1a: 'ch',
  0x1b: 'chh',
  0x1c: 'j',
  0x1d: 'jh',
  0x1e: 'ny',
  0x1f: 't',
  0x20: 'th',
  0x21: 'd',
  0x22: 'dh',
  0x23: 'n',
  0x24: 't',
  0x25: 'th',
  0x26: 'd',
  0x27: 'dh',
  0x28: 'n',
  0x2a: 'p',
  0x2b: 'f',
  0x2c: 'b',
  0x2d: 'bh',
  0x2e: 'm',
  0x2f: 'y',
  0x30: 'r',
  0x32: 'l',
  0x33: 'l',
  0x35: 'v',
  0x36: 'sh',
  0x37: 'sh',
  0x38: 's',
  0x39: 'h',
};
const MATRAS: Readonly<Record<number, string>> = {
  0x3e: 'a',
  0x3f: 'i',
  0x40: 'i',
  0x41: 'u',
  0x42: 'u',
  0x43: 'ri',
  0x45: 'e',
  0x47: 'e',
  0x48: 'ai',
  0x49: 'o',
  0x4b: 'o',
  0x4c: 'au',
};
const VIRAMA = 0x4d;
const NUKTA = 0x3c;
const ANUSVARA = 0x02;
const CANDRABINDU = 0x01;
const VISARGA = 0x03;
const DIGIT_ZERO = 0x66;
/** An anusvara reads "m" before these lip sounds (p, ph, b, bh, m) and "n" everywhere else. */
const LABIALS: ReadonlySet<number> = new Set([0x2a, 0x2b, 0x2c, 0x2d, 0x2e]);

/** The character's place in its script block, or -1 when it is in neither script. */
function slot(char: string): number {
  const code = char.codePointAt(0) ?? 0;
  if (code >= DEVANAGARI && code < DEVANAGARI + BLOCK) return code - DEVANAGARI;
  if (code >= GUJARATI && code < GUJARATI + BLOCK) return code - GUJARATI;
  return -1;
}

/** True when the text holds at least one Gujarati or Devanagari character. */
export function hasIndicScript(text: string): boolean {
  for (const char of text) if (slot(char) >= 0) return true;
  return false;
}

/** How a vowel, sign or digit reads on its own; "" for a sign with no sound of its own. */
function standalone(s: number, next: string | undefined): string {
  if (VOWELS[s] !== undefined) return VOWELS[s];
  if (s === ANUSVARA || s === CANDRABINDU)
    return next !== undefined && LABIALS.has(slot(next)) ? 'm' : 'n';
  if (s === VISARGA) return 'h';
  if (s >= DIGIT_ZERO && s < DIGIT_ZERO + 10) return String(s - DIGIT_ZERO);
  return '';
}

/** One word of script in English letters. Characters of any other script pass through unchanged. */
function wordToLatin(word: string): string {
  const chars = [...word];
  let out = '';
  /** True while the last consonant still carries its built-in "a". */
  let open = false;
  chars.forEach((char, at) => {
    const s = slot(char);
    if (s === NUKTA) return;
    if (s === VIRAMA || MATRAS[s] !== undefined) {
      out += MATRAS[s] ?? '';
      open = false;
      return;
    }
    if (open) out += 'a';
    open = CONSONANTS[s] !== undefined;
    out += s < 0 ? char : (CONSONANTS[s] ?? standalone(s, chars[at + 1]));
  });
  // A word-final built-in "a" is silent in both languages, so `open` is simply dropped here.
  return out;
}

/** The text with every Gujarati or Devanagari word written in English letters; everything else is untouched. */
export function transliterate(text: string): string {
  return text
    .normalize('NFC')
    .split(/([^\p{L}\p{M}\p{N}\u200c\u200d]+)/u)
    .map((part) => (hasIndicScript(part) ? wordToLatin(part) : part))
    .join('');
}
