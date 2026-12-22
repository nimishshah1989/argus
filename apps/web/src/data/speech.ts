import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SpeechEnglish, SpeechHeard, SpeechLang, SpeechStatus } from '@uptimo/shared';
import type { SpeakService } from '../ui/v2/voice-note.js';
import { http } from './client.js';

type Field = 'problem' | 'action';

/**
 * Voice entry's link to the server for one text box. While the status is unknown, or the plant has no speech
 * service, the sheet uses the phone's own recogniser. Recording what was approved never blocks the worker: a
 * failure there is dropped.
 */
export function useSpeechService(field: Field): SpeakService {
  const status = useQuery({
    queryKey: ['speech'],
    queryFn: () => http<SpeechStatus>('/api/v1/speech'),
    staleTime: 10 * 60_000,
    // One dropped answer would put every mic on this page on the phone's own recogniser for ten minutes.
    retry: 2,
  });
  const client = useQueryClient();
  return {
    server: status.data?.server === true,
    lang: status.data?.lang,
    plantLang: status.data?.plantLang,
    setLang: (lang: SpeechLang | null) => {
      void http<unknown>('/api/v1/speech/language', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lang }),
      })
        .then(() => client.invalidateQueries({ queryKey: ['speech'] }))
        .catch(() => undefined);
    },
    hear: (audio, lang) =>
      http<SpeechHeard>(`/api/v1/speech/notes?lang=${lang}&field=${field}`, {
        method: 'POST',
        headers: { 'content-type': audio.type },
        body: audio,
      }).catch(() => null),
    english: (text, lang) =>
      lang === 'en-IN'
        ? Promise.resolve(null)
        : http<SpeechEnglish>('/api/v1/speech/english', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text, lang }),
          })
            .then((reply) => reply.english.trim() || null)
            .catch(() => null),
    approved: (pair) =>
      void http<unknown>('/api/v1/speech/approved', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...pair, field }),
      }).catch(() => undefined),
  };
}
