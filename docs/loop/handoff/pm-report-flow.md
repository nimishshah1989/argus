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

## Status (22 Dec, 19:20Z)

- (a) merged as PR 1140 (92621b0), with the demo-test fixes and the unticked start on the old close.
- (b) and (c) in PR 1153 on `claude/project-thread-8xzjd2`. Seeds (protected files and test changes): step b, step c,
  review fixes, PM12 rework; `Plan-base:` is the last seed. Waits for Nimish's approval card before merge.
- As built: number stays on filing; `pm_report.signoffs` {maintenance, production, review}, one person each, own
  login (shared floor logins refused), production after maintenance, not the same person on both;
  `GET /tickets/:id/pm-pdf` (pm.view). PM12: confirm allowed to anyone who plans PMs, propose-date stays production's,
  not in the head's to-do list. Routes 304.
- Left: (d) demo sample of a full PM (PM19); machine page PM plan (row 44/PM27); PM types (PM30/31); remaining rows.
- Not verified on Cosmos or the demo. The see-through sticky header is the kit's glass token (another thread).
