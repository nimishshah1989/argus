import { passwordProblem } from '@uptimo/domain';

/**
 * Send a login on WhatsApp (30 Dec, Nimish): the admin taps one button in the People list, a new simple password is
 * set, and WhatsApp opens on the person's number with the user ID and password typed in. The message is built here in
 * the browser, so the password never sits in our own addresses, logs or audit lines; it only goes to WhatsApp.
 */

/**
 * The number as WhatsApp wants it: country code and digits, no plus. Indian mobiles saved without 91 (10 digits,
 * or 0 and 10 digits) get it added. Null when it cannot be a phone number.
 */
export function whatsappNumber(phone: string | null | undefined): string | null {
  const raw = (phone ?? '').trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!raw.startsWith('+')) {
    if (/^[6-9]\d{9}$/.test(digits)) return `91${digits}`;
    if (/^0[6-9]\d{9}$/.test(digits)) return `91${digits.slice(1)}`;
    if (/^91[6-9]\d{9}$/.test(digits)) return digits;
    if (/^0091[6-9]\d{9}$/.test(digits)) return digits.slice(2);
    return null;
  }
  if (digits.startsWith('91')) return /^91[6-9]\d{9}$/.test(digits) ? digits : null;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/** Short plain words a worker can read out and type on a phone: no look-alike letters (l, i, o). */
const WORDS = [
  'gear',
  'bolt',
  'nut',
  'drum',
  'belt',
  'pump',
  'tank',
  'pipe',
  'mesh',
  'cam',
  'hub',
  'jack',
  'fan',
  'key',
  'rack',
  'shaft',
  'tap',
  'deck',
  'cart',
  'dart',
  'tree',
  'lotus',
  'mango',
  'tiger',
  'eagle',
  'river',
  'sun',
  'star',
  'water',
  'grain',
  'brave',
  'happy',
  'sugar',
  'paper',
  'pen',
  'cup',
  'bus',
  'truck',
  'barn',
  'farm',
  'seed',
  'wheat',
  'rate',
  'mark',
  'yard',
  'hat',
  'cap',
  'neem',
  'kesar',
  'tara',
] as const;

const DIGITS_MIN = 1000;

/** A random whole number below `n`, from the browser's own random source (never Math.random). */
const cryptoRandom = (n: number): number => {
  const cut = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0]! < cut) return buf[0]! % n;
  }
};

/**
 * A simple password of its own for one person: a plain word and four digits ("gear4821"), always passing the
 * password rules (8 or more characters, not the username, not a common password). The person chooses their own
 * at the first sign-in, as with any temporary password.
 */
export function simplePassword(
  username: string,
  random: (n: number) => number = cryptoRandom,
): string {
  for (;;) {
    const word = WORDS[random(WORDS.length)]!;
    let digits = String(DIGITS_MIN + random(9000));
    while (word.length + digits.length < 8) digits += String(random(10));
    const password = `${word}${digits}`;
    if (!passwordProblem(password, username)) return password;
  }
}

/** Desktop: WhatsApp Web straight away. Phone: wa.me, which opens the WhatsApp app. */
export function whatsappUrl(number: string, text: string, onPhone: boolean): string {
  const body = encodeURIComponent(text);
  return onPhone
    ? `https://wa.me/${number}?text=${body}`
    : `https://web.whatsapp.com/send?phone=${number}&text=${body}`;
}

/** Whether this screen is a phone: then wa.me opens the app instead of WhatsApp Web. */
export const onPhone = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true;
