import { DEFAULT_GLOSSARY, normaliseText, splitWords, type Glossary } from './normalise.js';
import { spokenKind, type SpokenKind } from './spoken-kind.js';
import { spokenMachine, type SpokenMachine, type SpokenMachineOption } from './spoken-machine.js';

/** What a voice note says, as a card for the speaker to confirm before anything is raised. */
export interface NoteCard {
  readonly machine: SpokenMachine;
  readonly kind: SpokenKind;
  /** Glossary terms heard, in order: what the problem is about. */
  readonly terms: readonly string[];
}

/**
 * Endings a recogniser writes joined to the word before ("સ્પિન્ડલમાંથી", "स्पिंडलमें"). Longest first. Split off
 * only to find a glossary term; the words shown and stored are never changed.
 */
const ENDINGS = [
  'માંથી',
  'માં',
  'થી',
  'નો',
  'ની',
  'નું',
  'ને',
  'ના',
  'मांथी',
  'में',
  'से',
  'का',
  'की',
  'के',
];

function withEndingsApart(said: string, glossary: Glossary): string {
  return said.replace(/[\p{L}\p{M}]+/gu, (word) => {
    if (normaliseText(word, glossary).terms.length > 0) return word;
    const ending = ENDINGS.find((e) => word.endsWith(e) && word.length > e.length + 2);
    if (ending === undefined) return word;
    const stem = word.slice(0, -ending.length);
    return normaliseText(stem, glossary).terms.length > 0 ? `${stem} ${ending}` : word;
  });
}

/**
 * Reads a transcribed voice note into a card: the machine it names, stopped or running, and the glossary terms it
 * holds. Every field may be empty; the card then asks for it. Nothing here guesses beyond the words said.
 */
export function readNote(
  said: string,
  machines: readonly SpokenMachineOption[],
  glossary: Glossary = DEFAULT_GLOSSARY,
): NoteCard {
  const text = said.normalize('NFC');
  const words = splitWords(text);
  return {
    machine: spokenMachine(words, machines),
    kind: spokenKind(words),
    terms: normaliseText(withEndingsApart(text, glossary), glossary).terms,
  };
}
