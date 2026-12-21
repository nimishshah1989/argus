# ADR 0240: A nightly production-readiness score

- **Status:** accepted (Nimish, 21 Dec 2026: "wire them right away … wire each one of them as I find all of them useful";
  "carry on and do whatever you need to")

## Context

Nimish wants an objective answer to "is Argus ready to ship", not a feeling. On 21 Dec the coordinator proposed a fixed
scorecard of free tools with a pass mark each; Nimish asked for every one to be wired. The first run by hand scored
58 out of 100 (scorecard: https://claude.ai/artifact/U5UtyhFfnXUJWKvAfmB6YH). It also showed that several of the
proposed pass marks passed without proving much, and that two areas no tool covered (who can read the code and data,
and whether a release can be undone and a backup restored) were the weakest.

## Decision

1. Twelve areas, weights summing to 100: data protection 8, operations and recovery 10, leaked secrets 8 (gitleaks),
   security bugs in code 10 (CodeQL security-extended + Semgrep), vulnerable packages and the server image 8 (Trivy +
   Dependabot), API correctness 10 (Schemathesis), load and latency 10 (k6), page speed 8 (Lighthouse), broken links 4
   (lychee + a signed-in page crawl), web attack scan 6 (OWASP ZAP baseline), code quality 6 (SonarQube Community),
   data integrity 12 (row security, same-company links, `validate:full`).
2. Each area is green (full weight), amber (half) or red (none). A tool that did not run scores 0 as "missing", so a
   broken step never reads as a pass. Pass marks are the tightened ones: load p99 under 1 s with no server errors and a
   burst of cold analytics reads; phone pages 80+ (Floor 90+), desktop 90+; Trivy 0 critical and 0 high with a fix;
   SonarQube 0 open blocker/critical bug or vulnerability in shipped code and duplication under 3 %; CodeQL/Semgrep at
   most 0 open high findings in shipped code for green.
3. Findings judged false are listed with a reason in `tools/readiness/accepted.json`, never silenced in the tools.
   Data protection and operations are judged by hand in `tools/readiness/manual.json`, dated; past 35 days a green there
   drops to amber.
4. `.github/workflows/readiness.yml` runs nightly at 03:00 IST and on demand. It reports in the run summary and as the
   `readiness` artifact; it never blocks a merge. Load, fuzzing, Lighthouse and the crawl run against a demo company
   built inside the job (`tools/readiness/stack.sh`); ZAP runs signed out against the live demo. Nothing touches Cosmos.
5. Argus has no hand-written API description, so the run builds one from the server's route table
   (`tools/readiness/openapi.ts`). It covers paths and parameters, not request bodies, until a real description exists.
6. A value Postgres cannot read (SQLSTATE 22P02, e.g. `/api/v1/tickets/WR-1`) answers 404 when a path id is not a
   uuid and 422 otherwise, instead of 500. The fuzzer found four routes crashing this way.
7. The server image runs `apk upgrade` and drops npm, npx, corepack and yarn, which nothing in it runs (22 of its 25
   high CVEs were in npm's bundled tar).

## Consequences

- The score is a floor on known failure kinds, not proof the product is right: a wrong figure returns a clean 200.
  The answer-key and whole-database checks are what guard numbers.
- CodeQL on a private repository needs GitHub's paid code-security add-on (worth verifying when the repo goes
  private); the job is the one to drop if so, and Semgrep still covers most of it.
- A demo company in CI is about a tenth of Cosmos's size, so its load numbers are a floor. A Cosmos-sized synthetic
  plant is separate work.
