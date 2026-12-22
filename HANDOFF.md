# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Fix mic not starting voice notes" · **Branch:** claude/project-thread-uov2q0

## This PR: voice notes on the demo via Sarvam, machine codes written as the register does, mic start fixes

- Report (Bhaven, 21 Dec evening): on some taps the mic did not start recording.
- Cosmos (checked 22 Dec 06:34Z): speech.consent granted (21 Dec), SARVAM_API_KEY in server + worker, zero
  transcriptions ever; logs 21 Dec 12:40-14:52Z have no POST /speech/notes and no POST /tickets. Demo: no key in any
  container, so its mic used the phone's recogniser. Bhaven was most likely testing on the demo.
- Demo: the demo company now gets speech.consent {granted, keepAudio false} (`seed/demo-load.ts`); `reset.sh` copies
  the optional SecureString `/argus-demo/sarvam-api-key` into app.env (infra/DEMO.md). The parameter must be set once.
- "LT Zero Two" in the English is written "LT-02": `writeMachineCodes` (domain glossary, letters + number only) and
  "zero" read as 0; applied on the floor to Sarvam's English and to what fills the field (`floor/spoken-codes.ts`).
- Fix 1 (`ui/v2/speech.ts`): a recogniser that ends before it ever started is tried once more, then shows
  "That did not work" at once, instead of restarting in a loop under "Starting the microphone" until the 6 s watchdog.
- Fix 2 (`ui/v2/speak-field.tsx`): Start/Stop is disabled while the microphone is starting; a second tap used to read
  as Stop and end a session that had not begun ("Nothing to use yet").
- Tested: vitest `ui/v2/speech*` 19 pass (new `speech-start.test.ts`); gallery floor-speak, floor-voice-note,
  desk-close-speak 13 pass. Local app + Sarvam + Chromium fake mic with a Hindi clip: note read, Step 3 card
  filled (LT-02, Stopped, problem in English). Screenshots in project files voice-check/.
- Unverified: the exact phone/browser Bhaven used; real Android/iPhone behaviour of the recogniser.

## Next

- After merge + deploy: put the key in `/argus-demo/sarvam-api-key`, run /opt/demo/reset.sh, check the demo mic.
