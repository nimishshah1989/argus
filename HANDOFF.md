# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Score production readiness with automated checks" · **Branch:** claude/project-thread-1ow3l6

## This PR: real customer data out of git (issue 1060, ADR 0241) + one required check (ADR 0242)

- Removed from the tree: docs/discovery/{real-2026-11-13,source,bhavin-v3,atlas-poc}. They live in the backups bucket
  under `private-data/` (uploaded from Nimish's Mac, 21 Dec). `tools/private-data.ts` resolves them from `.private-data/`
  (git-ignored) or `ARGUS_PRIVATE_DATA`; `pnpm private-data:pull` fetches them.
- Readers moved: the PII guard (`tools/pii-sources.ts`), tools tests, the Cosmos seed CLI, the answer-key generator.
  ~20 server tests seed from pseudonymised copies in `fixtures/cosmos-seed/` (names -> Person NN, keys included).
- CI interim (repo public again for Actions minutes): `static`, `api`, `loop-tests` set ARGUS_PRIVATE_DATA_OPTIONAL=1,
  so the real-data tests skip with a warning and pii:scan does not run in CI. Locally a missing file still throws.
  Closing the gap = repo private + apply `infra/terraform/private-data.tf` (read role) + CI fetch step (ADR 0241 point 4).
- `ci-ok` job: always runs, fails if any CI job failed. Branch protection should require ci-ok, loop-guard, loop-tests,
  pr-meta.
- Five real first names in discovery notes replaced (pii:scan skips docs/discovery).

## Next

- Step 3: history rewrite dropping the 4 folders, after PR 1051 merges, with a merge freeze and force pushes allowed
  on main for the duration; then a GitHub Support cache purge (Nimish).
- Restore drill on the new account PASSED 21 Dec (7 min, counts identical); not yet in docs/plan/restore-drill-log.md.
  Weekly dump fixed (BACKUP_BUCKET pointed at the old account); new dump 21 Dec 12:01Z.
- Other threads own: API fuzz depth, Cosmos-sized load, security/quality triage, speed.
