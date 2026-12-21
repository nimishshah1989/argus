# ADR 0243: A broken nightly readiness run opens an issue for a person

- **Status:** accepted (21 Dec 2026, readiness step 10; Nimish: alerts go to him only, for now)

## Context

The nightly `Readiness` workflow (ADR 0240) only reported: a summary and an artifact nobody opens. The weekly
backup was broken for a month without anyone hearing. A check that is not read is not a check.

## Decision

`readiness.yml` gains an `alert` job that runs last on `main`, after every other job, whatever they ended with.
`tools/readiness/alert.ts` decides whether to raise an alert. It does so when a check job failed or was cancelled,
when an area has no result, when data integrity is red, or when no score exists at all. A low score on its own does
not raise one: the score is a trend, while a broken check is news.

An alert opens a GitHub issue labelled `readiness-alert` and assigns it to the repository variable
`READINESS_ALERT_TO`, which defaults to the repository owner. GitHub emails the assignee at the address on their
GitHub account. If that issue is still open, a later failing night adds a comment to it instead of opening a new
one. Closing the issue re-arms the alert.

No email address or chat hook is stored in the repository. Who gets the alert is set in the repository variable, or
by GitHub notification settings.

## Consequences

- To add a person, set `READINESS_ALERT_TO` to their GitHub login (one login; for a team, assign a team account).
- The email lands only if the assignee's GitHub notifications for "Participating" are on for email (the default).
- The live Cosmos data checks (readiness step 23) are not part of this run; when they are added, their red result
  alerts the same way.
