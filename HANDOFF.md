# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2027-01-01 · **By:** project thread "Fix voice entry of machine names" · **Branch:** claude/project-thread-n7gjx9

## This PR: Step 1 Speak button off; dates on old complaints

- Nimish 1 Jan 08:25Z on Cosmos: speaking the machine name on Report a problem came out wrong; "remove that part for
  now; let people type". ADR 0411.
- `SPEAK_WHOLE_REPORT = false` in `screens/v2/floor/Page.tsx` stops wiring the Step 1 sheet, so Step 1 starts with
  Find a machine. Step 3's Speak (problem) and the close-form mic stay. `readNote` and `speak.report.*` kept.
- Typing already forgives spaces, dashes, case and leading zeros ("vc10" finds VC-10); searches codes, not names.
- My complaints / open jobs: `floor/moment.ts` shows the time alone only for today on the plant clock, else the date.
- Seed: plan/floor-no-machine-voice-seed (floor-voice.spec, floor-order-lists, moment.test, ADR, scope).

## Blocked

- None. Merge held until the coordinator says Cosmos training (1 Jan) is over: main deploys to Cosmos.

## Next

- Before turning voice back on: test on a real phone mic at Cosmos (Nimish's screenshot showed the Mac could not
  reach the chosen phone microphone, so bad sound may be part of the cause), then flip the switch and restore pins.
