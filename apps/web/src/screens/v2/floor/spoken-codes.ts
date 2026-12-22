import { writeMachineCodes, type SpokenMachineOption } from '@uptimo/domain/glossary';
import type { SpokenText } from '../../../ui/v2/speak-field.js';
import type { SpeakService } from '../../../ui/v2/voice-note.js';

/**
 * Machine codes in the English the office reads are written as the register writes them: "LT Zero Two" from a voice
 * note becomes "LT-02". The worker's own words are left as said.
 */
export function withMachineCodes(
  service: SpeakService,
  machines: readonly SpokenMachineOption[],
): SpeakService {
  return {
    ...service,
    hear: async (audio, lang) => {
      const heard = await service.hear(audio, lang);
      if (!heard || heard.english === null) return heard;
      return { ...heard, english: writeMachineCodes(heard.english, machines) };
    },
  };
}

/** What "Looks right" puts in the field, with the codes in its English written as the register writes them. */
export function spokenWithCodes(
  said: SpokenText,
  machines: readonly SpokenMachineOption[],
): SpokenText {
  return { ...said, text: writeMachineCodes(said.text, machines) };
}
