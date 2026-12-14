import { normaliseText } from '@uptimo/domain/glossary';
import type { SpeechLang } from './speech.js';

/** The English a person is asked to check, the glossary terms found in it, and how it was made. */
export interface SpokenEnglish {
  english: string;
  terms: readonly string[];
  /** `rules`: the word list and the script table on this phone. `ai`: translated by the server. */
  via: 'rules' | 'ai';
}

/** Turns what was said into the English to check. A screen may pass its own (a server translation). */
export type SpeakConvert = (said: string, lang: SpeechLang) => Promise<SpokenEnglish>;

/**
 * The conversion that needs no service: Gujarati or Devanagari script read into English letters by the rule table,
 * and every known spelling folded into its glossary term. It is a word-for-word reading, not a translation, which
 * is why the sheet asks the person to check it.
 */
export const rulesToEnglish: SpeakConvert = (said) => {
  const { normalised, terms } = normaliseText(said);
  const english = normalised.charAt(0).toUpperCase() + normalised.slice(1);
  return Promise.resolve({ english, terms, via: 'rules' });
};
