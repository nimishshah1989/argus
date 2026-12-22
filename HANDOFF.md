# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Find why Bhaven got logged out" · **Branch:** claude/project-thread-viwefx

## This PR: a release no longer wipes the demo

- Cause (22 Dec 14:06Z): every main deploy ran `update.sh` -> `reset.sh`, which deletes and rebuilds the demo company.
  That deletes every session and gives every ticket a new id, so Bhaven and a colleague were signed out mid-use and
  their open ticket page broke. Cosmos was not involved (no 401s in /uptimo/staging/server 12:40-14:20Z).
- Fix: `update.sh` runs `reset.sh release`: stop server/worker, migrate, refresh trial addresses, `compose up`, health.
  No demo:reset, so the company, tickets and sign-ins survive. Nightly reset (21:00Z) and `reset.sh` by hand unchanged
  (rebuild + trial sweep + addresses). `reset.sh trial ...` unchanged. Trials are other tenants: never touched by either.
- The deploy job ships these scripts before running update.sh, so this PR's own release already uses `release`.
- Consequence: changes to the demo's invented data show only after the next nightly reset (written in infra/DEMO.md).
- No ADR file (docs/adr is plan-only); decision written in infra/DEMO.md next to ADR 0190's paragraph.

## Next

- After merge: check the demo deploy log says "demo release: ok" and a session signed in before the deploy still works.
- Unverified: the release path on the real box (bash -n only; the demo keeps no request logs).
