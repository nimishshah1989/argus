import { spokenLetters } from './letters.js';
import { wordKey } from './normalise.js';
import { numberWord, readNumber } from './numbers.js';

/** A machine as the reader needs it: its id and its code ("VC-22"). */
export interface SpokenMachineOption {
  readonly id: string;
  readonly code: string;
}

export interface SpokenMachine {
  /** The one machine the note names, or null when it names none or several fit. */
  readonly id: string | null;
  /** How it was found: letters and number ("वीसी बाईस"), or a number alone ("बाईस नंबर"). */
  readonly how: 'code' | 'number' | null;
  /** Every machine that fits, for the card to offer when there is more than one. */
  readonly candidates: readonly string[];
  /** The words of the note that named it, [start, end). */
  readonly span: readonly [number, number] | null;
}

interface Code {
  id: string;
  letters: string;
  number: number;
}

const NONE: SpokenMachine = { id: null, how: null, candidates: [], span: null };
/** Letters a speaker or recogniser swaps: "बीसी" heard for VC. */
const SWAPS: readonly (readonly [string, string])[] = [
  ['B', 'V'],
  ['V', 'B'],
  ['W', 'V'],
];
/** "number" said before or after the figure: "नंबर", "નંબર", "no". */
const NUMBER_WORDS = new Set(['nambar', 'number', 'no', 'num', 'nanbar'].map((w) => wordKey(w)));

function codesOf(machines: readonly SpokenMachineOption[]): Code[] {
  const out: Code[] = [];
  for (const m of machines) {
    const match = /^([A-Za-z]+)\.?[-\s]?(\d+)$/.exec(m.code.trim());
    if (match) out.push({ id: m.id, letters: match[1]!.toUpperCase(), number: Number(match[2]) });
  }
  return out;
}

function variants(letters: string): string[] {
  const all = new Set([letters]);
  for (const [from, to] of SWAPS) if (letters.includes(from)) all.add(letters.replaceAll(from, to));
  return [...all];
}

/** Letters spelled by words[at..], joined over up to three words ("वी सी", "એચ એમ સી"), that start a known code. */
function lettersAt(words: readonly string[], at: number, prefixes: ReadonlySet<string>) {
  let letters = '';
  let found: { letters: string[]; used: number } | null = null;
  for (let used = 1; used <= 3 && at + used <= words.length; used++) {
    const part = spokenLetters(words[at + used - 1]!);
    if (part === null) break;
    letters += part;
    const fits = variants(letters).filter((v) => prefixes.has(v));
    if (fits.length > 0) found = { letters: fits, used };
  }
  return found;
}

/** A word that carries both halves: "VC-22", "vc22", "वीसी-२२". */
function joined(word: string): { letters: string; number: number } | null {
  const match = /^(.+?)-?(\d+)$/u.exec(wordKey(word));
  if (!match) return null;
  const letters = spokenLetters(match[1]!);
  return letters === null ? null : { letters, number: Number(match[2]) };
}

function pick(codes: Code[], letters: readonly string[], number: number): string[] {
  return codes.filter((c) => c.number === number && letters.includes(c.letters)).map((c) => c.id);
}

function byCode(words: readonly string[], codes: Code[]): SpokenMachine | null {
  const prefixes = new Set(codes.map((c) => c.letters));
  for (let at = 0; at < words.length; at++) {
    const one = joined(words[at]!);
    if (one) {
      const ids = pick(codes, variants(one.letters), one.number);
      if (ids.length > 0) return found(ids, 'code', [at, at + 1]);
    }
    const head = lettersAt(words, at, prefixes);
    if (head === null) continue;
    let from = at + head.used;
    if (words[from] !== undefined && NUMBER_WORDS.has(wordKey(words[from]!))) from += 1;
    const num = readNumber(words.slice(from, from + 2));
    if (num === null) continue;
    const ids = pick(codes, head.letters, num.value);
    if (ids.length > 0) return found(ids, 'code', [at, from + num.used]);
  }
  return null;
}

/** Letters of a known code within the next three words, as in "तीस नंबर वाली टीसी"; null when none. */
function lettersAfter(words: readonly string[], from: number, prefixes: ReadonlySet<string>) {
  for (let at = from; at < from + 3 && at < words.length; at++) {
    const head = lettersAt(words, at, prefixes);
    if (head) return head.letters;
  }
  return null;
}

/** "बाईस नंबर मशीन", "machine number 22": a number beside the word number, or beside the word machine. */
function byNumber(words: readonly string[], codes: Code[]): SpokenMachine | null {
  const keys = words.map((w) => wordKey(w));
  for (let at = 0; at < words.length; at++) {
    const value = numberWord(words[at]!);
    if (value === null) continue;
    const near = [keys[at - 1], keys[at + 1]];
    if (
      !near.some(
        (k) => k !== undefined && (NUMBER_WORDS.has(k) || /^(m[ae]?sh?in|machine)/.test(k)),
      )
    )
      continue;
    const all = codes.filter((c) => c.number === value);
    if (all.length === 0) continue;
    // "तीस नंबर वाली टीसी", "ત્રીસ નંબર નું ટીસી": the letters may follow a few words on.
    const after = lettersAfter(words, at + 1, new Set(all.map((c) => c.letters)));
    const ids = all.filter((c) => after === null || after.includes(c.letters)).map((c) => c.id);
    return found(ids, after === null ? 'number' : 'code', [at, at + 1]);
  }
  return null;
}

function found(ids: string[], how: 'code' | 'number', span: [number, number]): SpokenMachine {
  const unique = [...new Set(ids)];
  return { id: unique.length === 1 ? unique[0]! : null, how, candidates: unique, span };
}

/**
 * Which machine a voice note names, read from its words as said. Letters and number together are trusted; a number
 * alone only offers every machine with that number. Nothing is guessed from similar-sounding names.
 */
export function spokenMachine(
  words: readonly string[],
  machines: readonly SpokenMachineOption[],
): SpokenMachine {
  const codes = codesOf(machines);
  return byCode(words, codes) ?? byNumber(words, codes) ?? NONE;
}

/** Punctuation that may close a word in written text ("LT-02," "two."); kept when the code replaces the words. */
const TRAILING = /[.,;:!?)\]।]+$/u;

/**
 * The text with each machine it names by letters and number ("LT Zero Two", "एलटी 02") written the way the register
 * writes the code ("LT-02"). A number alone, or several machines that fit, are left as they were said.
 */
export function writeMachineCodes(text: string, machines: readonly SpokenMachineOption[]): string {
  const codes = codesOf(machines);
  const codeOf = new Map(machines.map((m) => [m.id, m.code.trim()]));
  // Even entries are the words (with any closing punctuation), odd entries the spaces between them, kept as written.
  const tokens = text.split(/(\s+)/u);
  const words = tokens.filter((_, i) => i % 2 === 0).map((w) => w.replace(TRAILING, ''));
  let at = 0;
  while (at < words.length) {
    const hit = byCode(words.slice(at), codes);
    const code = hit?.id ? codeOf.get(hit.id) : undefined;
    if (!hit?.span || code === undefined) break;
    const [from, to] = [at + hit.span[0], at + hit.span[1]];
    const last = tokens[2 * (to - 1)]!;
    tokens.splice(2 * from, 2 * (to - from) - 1, code + (last.match(TRAILING)?.[0] ?? ''));
    words.splice(from, to - from, code);
    at = from + 1;
  }
  return tokens.join('');
}
