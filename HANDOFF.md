# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Fix mic not starting voice notes" · **Branch:** claude/project-thread-uov2q0

## This PR: the floor mic says at once when it cannot start, and a second tap no longer cancels it

- Report (Bhaven, 21 Dec evening): on some taps the mic did not start recording.
- Cosmos logs 21-22 Dec (read-only): many `GET /api/v1/speech`, zero `POST /api/v1/speech/notes`. So Cosmos runs the
  phone's own recogniser (Web Speech), not Sarvam voice notes: `speech.consent` is not granted there (or no key).
- Fix 1 (`ui/v2/speech.ts`): a recogniser that ends before it ever started is tried once more, then shows
  "That did not work" at once, instead of restarting in a loop under "Starting the microphone" until the 6 s watchdog.
- Fix 2 (`ui/v2/speak-field.tsx`): Start/Stop is disabled while the microphone is starting; a second tap used to read
  as Stop and end a session that had not begun ("Nothing to use yet").
- Tested: vitest `ui/v2/speech*` 19 pass (new `speech-start.test.ts`); gallery floor-speak, floor-voice-note,
  desk-close-speak 13 pass. Local app + Sarvam + Chromium fake mic with a Hindi clip: note read, Step 3 card
  filled (LT-02, Stopped, problem in English). Screenshots in project files voice-check/.
- Unverified: the exact phone/browser Bhaven used; real Android/iPhone behaviour of the recogniser.

## Next

- Nimish: turn on Sarvam voice notes for Cosmos (setting `speech.consent` granted + SARVAM_API_KEY on the box).
  The recording path (MediaRecorder) does not depend on the phone's speech service.
