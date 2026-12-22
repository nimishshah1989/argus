# Handoff: PM report flow (ADR 0276), Bhaven PM8, PM12-PM17

Branch: local `pm-report-flow` in /home/claude/wt-pmb, from main after PR 1131. Pushes to `claude/project-thread-8xzjd2`
once PR 1133 (cell names) has merged (one branch per thread). Seed commit: ADR 0276.

## Steps
- (a) No auto job on a locked date's day (`pm.advance` onItsDay tells the people instead, counts `due`); start raises a
  ticket with provisional ref `PMD-<n>`; handover gives `PM-<n>`. Seed edits: pm-lifecycle*.test.ts `raised: 1`
  cases (lines ~427, checklist ~87, review ~225) and the reply-contract/openapi pins if routes change.
- (b) Report form: note per point, section comments, remarks, people from join/leave, stage draft/submitted;
  draft save route (partial PATCH, never closes).
- (c) Review remarks (maintenance head / works manager), handover (production + maintenance supervisor, time),
  PDF CE-MTN-F-10 with status line until handover.
- (d) Demo samples of a full PM (PM19); PM12 maintenance-side confirm.

## Status
- Seed committed locally (62c273614). Nothing built yet.
