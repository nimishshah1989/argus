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
