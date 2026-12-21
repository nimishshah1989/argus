# ADR 0241: Real customer data lives outside git

- **Status:** accepted (21 Dec 2026, readiness step 2; Nimish approved the clean-up "scrubbing included" and chose "raw
  exports only" on 21 Dec)

## Context

The readiness run (ADR 0240) found the repository public, with Cosmos's raw exports committed: real logins and names,
ticket exports, the Cosmos workbook, Bhaven's live configuration and source, and a discovery-call transcript
(`docs/discovery/real-2026-11-13/`, `docs/discovery/source/`, `docs/discovery/bhavin-v3/`, `docs/discovery/atlas-poc/`).
Making the repository private stops new readers but not the copies already in history, forks and caches. History can
only be cleaned (and GitHub's cached views purged) once nothing at the tip still needs the files.

Code that reads them: four tests (`apps/server/test/cosmos-seed.test.ts`, `tools/answer-key.test.ts`,
`packages/domain/test/glossary.test.ts`, `tools/no-utility-guess.test.ts`), two hand-run tools (`seed/cosmos.ts`,
`tools/answer-key/generate.ts`) and the PII guard itself: `tools/pii-sources.ts` builds its deny-list of real names
from `users.json`, the ticket export and the workbook, so `pnpm pii:scan` (every CI run, every precheck) needs them.

## Decision

1. The raw files move to the existing private backups bucket in ap-south-1 (encrypted, versioned, public access blocked,
   TLS only), under a new `private-data/` prefix. Nothing is copied anywhere else.
2. Code finds them through one helper, `privateData(relativePath)`, which reads `ARGUS_PRIVATE_DATA` (default
   `.private-data/` at the repo root, git-ignored). The relative layout keeps today's folder names, so
   `docs/discovery/real-2026-11-13/x.xlsx` becomes `<dir>/real-2026-11-13/x.xlsx`.
3. A test that needs a file fails with a message naming the fetch command when the file is missing. It never skips:
   a silent skip would let the oracle stop running without anyone noticing.
4. CI fetches the folder before tests with a read-only role (`s3:GetObject` and `s3:ListBucket` on `private-data/*`
   only), trusted for this repository's pull requests and main. It is created only after the repository is private, so
   no fork's workflow can assume it.
5. The PII guard reads its source lists through the same helper, so the CI static job fetches the folder too. A
   keyed-hash deny-list (no AWS needed) was considered and left out: the four tests need the fetch anyway, and one
   mechanism is easier to keep working than two.
6. `pnpm private-data:pull` fetches the folder for a developer with AWS access.
7. After this merges and every open branch has merged main, history is rewritten to drop the four folders, and GitHub
   Support is asked to purge cached views (readiness steps 3 and 4).

## Pseudonymised seed inputs (21 Dec 2026)

About 20 server test files seed the real plant from the platform export and Bhavin's live configuration and glossary.
Skipping them all in CI would gut the server suite. Like the answer key (which Nimish kept), they use pseudonymised
copies in `fixtures/cosmos-seed/` (same folder names): every person name, object keys included, becomes `Person NN`
and phones become `+9199999NNNNN` (`scripts/pseudonymise-export.ts`, run by hand); `pnpm pii:scan` covers them. Machine
codes, cells and breakdown counts stay as they are. Two oracle tests run Bhavin's own code (`bhavin-v3/app.js`,
`ref.js`), which stays outside git; those skip where CI cannot fetch it.

## Interim (21 Dec 2026)

The repository is public again for a few hours (Actions minutes; no paid GitHub plan), so the CI role in point 4 is NOT
created yet. Until it is, CI sets `ARGUS_PRIVATE_DATA_OPTIONAL=1` in `static`, `api` and `loop-tests`: the tests that
need the real files skip with a printed warning, and `pnpm pii:scan` prints a `::warning::` and does not run. Anywhere
the variable is unset (every developer machine) a missing file still throws. This is a known gap in the PII guard for
CI; it closes when the role exists and the variable is removed. The files are uploaded (117 files, 21 Dec).

## Consequences

- A developer without AWS access cannot run the four tests or `pnpm pii:scan`; everything else is unaffected.
- Order: the repository goes private, Nimish applies the role, then the PR that moves the files can go green.
- The answer key (`fixtures/answer-key/`) is pseudonymised and stays unless Nimish chooses otherwise on the step 2 card.
- Terraform gains one role and one policy; Nimish applies it.
