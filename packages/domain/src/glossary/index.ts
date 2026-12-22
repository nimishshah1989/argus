export { GLOSSARY_TERMS, DISTINCT_WORDS, type GlossaryTerm } from './terms.js';
export { hasIndicScript, transliterate } from './transliterate.js';
export {
  DEFAULT_GLOSSARY,
  buildGlossary,
  normaliseText,
  wordKey,
  type ConfirmedSpelling,
  type Glossary,
  type Normalised,
  type NormalisedWord,
} from './normalise.js';
export { editDistance, nearestTerm, suggestSpellings, type SpellingSuggestion } from './suggest.js';
export { corrections, type Correction, type HeardPair } from './learn.js';
export { numberWord, readNumber } from './numbers.js';
export { spokenLetters } from './letters.js';
export {
  spokenMachine,
  writeMachineCodes,
  type SpokenMachine,
  type SpokenMachineOption,
} from './spoken-machine.js';
export { spokenKind, type SpokenKind } from './spoken-kind.js';
export { readNote, type NoteCard } from './note-card.js';
