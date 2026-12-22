# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Change demo password" · **Branch:** claude/project-thread-ioxk2s

## This PR: the demo password may be as short as any other login's (8 characters)

- Ask (Nimish, 22 Dec 12:08Z): change the demo password to a shorter one he chose (9 characters).
- `demo:create` / `demo:reset` refused any DEMO_PASSWORD under 12 characters, so the nightly demo reset would
  fail once the new one is in `/argus-demo/demo-password`. The floor is now 8, the same as `MIN_PASSWORD_LENGTH` in the
  domain password rules (not imported: the domain public API is frozen by a test). infra/DEMO.md says 8+.
- The live demo logins are changed in place (argon2id hash written to `login.password_hash` on the demo database)
  and the SSM parameter updated, through Remote Control on Nimish's Mac (profile uptimo-tf). Never put the
  password itself in the repo: it is public.
- Tested: `apps/server/test/demo-company.test.ts` (short password still refused).

## Next

- After merge + deploy: the 02:30 IST nightly reset rebuilds the demo with the new password; check it once.
