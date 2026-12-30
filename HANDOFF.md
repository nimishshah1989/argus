# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Write the Uptimo brochures" · **Branch:** claude/project-thread-hav9zh

## This PR: the emergency screens' Gujarati line is a per-company switch

- Nimish, 30 Dec: Hindi first, a regional language on request. `features.emergencyGujarati: false` drops the
  Gujarati line from the emergency floor words (`emergency.duo.*`); absent or true keeps all three (`tri.*`).
- Cosmos and Resource never had the key, so they keep English, Hindi and Gujarati with no data change.
- The demo (and its prospect trials) are written with it off; `company:new` turns it off unless the company
  language is Gujarati. An admin flips it in the `features` setting. Sound, alerts and who is called: unchanged.
- Seed: plan/emergency-line-seed (apps/server/test/emergency-regional-line.test.ts). Screen: S73-emergency (words only).

## Blocked

- None.

## Next

- After deploy + the nightly demo reset: the demo's emergency screens read "Emergency · आपातकाल"; retake the
  brochure p7 and guide p11 screens and tell the website and film threads.
