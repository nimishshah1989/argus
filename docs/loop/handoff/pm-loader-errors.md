# Handoff: PM plans loader says why it failed

- Why: Nimish's dry run on staging (13 Dec, 16:10Z) exited 1 with a blank line. A refused connection to `localhost` reaches Node as an AggregateError with an empty message, and `main()` printed only `error.message`. Most likely the tunnel was not open, or OWNER_URL was unset in that terminal. Unverified until he reruns.
- `apps/server/src/seed/pm-plans-load.ts`: `describeFailure` joins the message, the code and the inner errors, and adds a tunnel hint on ECONNREFUSED. An empty DATABASE_URL is now refused up front.
- Tests: `apps/server/test/pm-plans-load-errors.test.ts`, 2 passed locally. Manual run against a closed port printed the tunnel hint.
