# Handoff: Hindi and Gujarati voice notes stay on Sarvam (22 Dec 2026)

Bhaven, 22 Dec evening on the demo: Hindi and Gujarati "not accurate", "bearing" came out as "bing", Gujarati
becomes English while Hindi stays Hindi (BD-0550's corrective action was Hindi in English letters).

What the demo database showed (read-only, 22 Dec 16:08Z, `ai_suggestion` feature `transcription`):

- Three notes went through Sarvam (`sarvam/saaras:v4`), one Hindi and two Gujarati. All three came back as clean
  English ("The coolant pipe had burst, and I changed it.").
- BD-0550's note is `model_ref = browser`: the phone's own recogniser. It heard "बिंग" for bearing and gave no
  English, so the sheet's word-list step spelled the Hindi in English letters. Language did not matter; the path did.
- The demo plant has no glossary words, so Sarvam received no hints at all.
- Why that note left Sarvam is not provable (the server's log restarted at 16:00Z). No failed transcription row
  exists, so the request never reached the speech call: the likely cause is the 512 KB body limit (today's notes
  ran about 120 to 200 kbit/s, so a 25-second note is over it), or the status call failing once.

What changed:

- `voice-note.ts`: records at 48 kbit/s where the phone obeys, in 1 s slices, and stops a note at 90% of the limit.
- `speak-state.ts`: a failed note still moves the sheet to the phone's recogniser (the gallery test
  floor-voice-note.spec.ts pins that; asking twice first goes with the seed). While the backup is in use the sheet keeps a line above
  box 1 (`speak.backup`): "Backup in use: this phone's own voice typing, not the plant's voice service...", and the
  English box says it was made from the word list. Closing and reopening the sheet tries the service again.
- `data/speech.ts`: the speech status is retried twice.
- `sarvam.ts`: when the English leg fails, the heard words are translated as text (`sarvam-translate:v1`), with one
  more try on 429. Measured 22 Dec: 6 of 96 English legs came back 429 when notes were read back to back.
- `hints.ts`: built-in part words fill the hint list after the plant's own words and corrections.

Measured (synthetic, Sarvam-voiced clips, 16 sentences x clean/noisy, /mnt/project-files/voice-accuracy/):
Sarvam heard them almost word for word (WER 0 to 0.014) with or without hints, so the clips cannot show a hint gain.
Real floor recordings are still needed for that, and for comparing other services.

Follow-up in the same PR (Nimish's yes to test changes, 22 Dec 16:52Z; seed plan/voice-accuracy-seed 51eebea):

- `SPEECH_AUDIO_MAX_BYTES` 512 KB -> 2 MB (seed moves the 413 test to 2 MB).
- `POST /api/v1/speech/english` (route count 301 -> 302 on the seed): typed or corrected Gujarati/Hindi get Sarvam's
  English (`serverOrRules` in speak-convert.ts); the word list is used only when that fails.
- Two failed notes in a row before the phone's recogniser (`speak.status.notePhone`); the seed's gallery test covers
  it, and a new one covers English for corrected words.

Unverified: real iPhone bitrate after the 48 kbit/s ask; the gain from hints on real floor voices.
