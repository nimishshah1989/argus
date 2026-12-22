import { hasIndicScript, normaliseText } from '@uptimo/domain/glossary';
import type { SpeechLang } from './speech.js';

/** The English a person is asked to check, the glossary terms found in it, and how it was made. */
export interface SpokenEnglish {
  english: string;
  terms: readonly string[];
  /** `rules`: the word list and the script table on this phone. `ai`: translated by the server. */
  via: 'rules' | 'ai';
}

/** Turns what was said into the English to check. A screen may pass its own (a server translation). */
/** One written word of any script, with a hyphen or apostrophe allowed inside. */
const WORD = /[\p{L}\p{M}\p{N}\u200c\u200d]+(?:[-'][\p{L}\p{M}\p{N}\u200c\u200d]+)*/gu;

export type SpeakConvert = (said: string, lang: SpeechLang) => Promise<SpokenEnglish>;

/**
 * The conversion that needs no service: Gujarati or Devanagari script read into English letters by the rule table,
 * and every known spelling folded into its glossary term. It is a word-for-word reading, not a translation, which
 * is why the sheet asks the person to check it.
 */
export const rulesToEnglish: SpeakConvert = (said) => {
  const { terms } = normaliseText(said);
  // Word by word, so numbers ("2.5 bar"), punctuation and machine codes ("VC-6") stay as written.
  const english = said.trim().replace(WORD, (word) => {
    const one = normaliseText(word);
    return one.terms.length > 0 || hasIndicScript(word) ? one.normalised : word;
  });
  return Promise.resolve({
    english: english.charAt(0).toUpperCase() + english.slice(1),
    terms,
    via: 'rules',
  });
};

/**
 * The server's English when the plant reads voice on the server, else (or when it fails) the word list. The word
 * list only spells Gujarati and Hindi in English letters, so it is the last resort (22 Dec, BD-0550).
 */
export function serverOrRules(
  english: ((text: string, lang: SpeechLang) => Promise<string | null>) | undefined,
): SpeakConvert {
  if (!english) return rulesToEnglish;
  return async (said, lang) => {
    const made = await english(said.trim(), lang).catch(() => null);
    if (!made) return rulesToEnglish(said, lang);
    return { english: made, terms: normaliseText(said).terms, via: 'ai' };
  };
}
