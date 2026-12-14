import { z } from 'zod';

/** The languages a floor worker can speak in (ADR 0105). */
export const SPEECH_LANGS = ['gu-IN', 'hi-IN', 'en-IN'] as const;
export type SpeechLang = (typeof SPEECH_LANGS)[number];

/** One voice note: about 30 seconds of speech as a phone records it. */
export const SPEECH_AUDIO_MAX_BYTES = 512 * 1024;
export const SPEECH_AUDIO_TYPES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav'] as const;
/** The text boxes that have a mic. */
export const SPEECH_FIELDS = ['problem', 'action'] as const;

const text = z.string().trim().max(2000);

export const speechQuerySchema = z
  .object({ lang: z.enum(SPEECH_LANGS), field: z.enum(SPEECH_FIELDS) })
  .strict();

/** setting key 'speech.consent': the plant's signed yes to sending voice notes to the speech service. */
export const speechConsentSchema = z.object({
  status: z.enum(['granted', 'withdrawn']),
  signedOn: z.string().date(),
  /** Keep the recording for 90 days so the service can be measured and taught on the plant's own voices. */
  keepAudio: z.boolean(),
});

/** `GET /speech`: whether this plant's voice notes are read on the server; if not, the phone's own recogniser is used. */
export const speechStatusSchema = z.object({ server: z.boolean() }).strict();
export type SpeechStatus = z.infer<typeof speechStatusSchema>;

/** `POST /speech/notes`: what the service heard, in the worker's language, and its English when it gave one. */
export const speechHeardSchema = z
  .object({ noteId: z.string().uuid(), heard: z.string(), english: z.string().nullable() })
  .strict();
export type SpeechHeard = z.infer<typeof speechHeardSchema>;

/**
 * `POST /speech/approved`: the text the worker approved, beside what was heard. With `noteId` it completes a voice
 * note; without, it records a pair from the phone's own recogniser. The pair is what the glossary learns from.
 */
export const speechApprovedSchema = z
  .object({
    noteId: z.string().uuid().optional(),
    lang: z.enum(SPEECH_LANGS),
    field: z.enum(SPEECH_FIELDS),
    heard: text.min(1),
    approved: text.min(1),
    english: text,
  })
  .strict();
export type SpeechApproved = z.infer<typeof speechApprovedSchema>;

/** `GET /speech/learned`: how often the worker changed nothing, and the words they keep correcting. */
export const speechLearnedSchema = z
  .object({
    notes: z.number().int(),
    unchanged: z.number().int(),
    corrections: z.array(
      z.object({ heard: z.string(), approved: z.string(), count: z.number().int() }).strict(),
    ),
  })
  .strict();
export type SpeechLearned = z.infer<typeof speechLearnedSchema>;
