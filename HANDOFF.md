# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Add machines from photos" · **Branch:** claude/project-thread-ua58jp

## This PR: photos on Add machine; "Add from photos" removed (ADR 0410)

- Nimish 30 Dec 13:31Z: no separate "Add from photos" screen. The normal Add machine form (every kind) now has a
  "Photos (if you have them)" box: machine photo and nameplate photo, both optional, preview, Change, Remove.
- Save adds the machine, then puts each photo in its documents as "<code> machine photo" / "<code> nameplate"
  (shrunk to 2,000 px JPEG). Nothing reads the photos: no AI, no Amazon limit, works on every company.
- A failed photo never undoes or duplicates the machine: the form stays open, Save sends only that photo.
- Removed: the S91 screen (`screens/v2/machine-photos/`), its entry, `/settings/machines?photos=`, its gallery view.
  New gallery view `?view=v2-add-machine`. Form kit takes `extra` (inputs under the fields).
- Seed: plan/machine-photos-on-add-seed (ADR 0410, scope docs, add-machine-photos.test.ts, S91 test removed).

## Blocked

- None.

## Next

- Server plate reading and lookup routes (ADR 0380–0384) are unused now; a cleanup PR can remove them and the
  AI_PLATE/LOOKUP env keys. The uptimo-lookup IAM keys (both accounts) can be deleted then.
- AWS case 179861543600229 (prod Bedrock limits) no longer blocks anything.
