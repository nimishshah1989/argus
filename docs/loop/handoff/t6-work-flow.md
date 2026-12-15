# Handoff — T6, a person's working day and the Work Flow page (14 Dec 2026)

**Thread:** "Show each person's working day" · **Branch:** claude/project-thread-7y1y8z · Blocks: migrations 0045–0049 (none used), ADRs 0110–0114 (0110, 0111 used).

## Done (server side)

- `@uptimo/domain/workflow`: `personDay` (one person's plant day as blocks that tile it) and `workFlowMonth` (Bhavin's Work Flow panels for a month, a "right now" panel, and one day opened). ADR 0110.
- `GET /api/v1/analytics/work-flow?month=YYYY-MM&day=YYYY-MM-DD`: supervisors and above. Reply schema `packages/shared/src/work-flow-reply.ts`.
- The assignment loop (ADR 0111): `GET /api/v1/my/actions` and `PUT /api/v1/my/actions/:key` `{ done, note }`. Done resolves the Action Center item itself.
- No migration and no table.

## Proof

- `packages/domain/test/workflow-day.test.ts`: a day built from overlapping stretches adds up to exactly 1,440 minutes with no overlap and no hole; gaps stay gaps; 1,380 minutes on a clock-change day.
- `packages/domain/test/workflow-month.test.ts`: every panel on a small plant.
- `apps/server/test/my-actions.test.ts`: a supervisor assigns an Action Center item, the assignee sees it in their list, answers not done, then done, and the item is Resolved on the Action Center.
- `apps/server/test/analytics-work-flow.test.ts`: the route against Postgres, roles, tenancy, no free text in the reply.

## Next

1. The Work Flow page (web): wireframe and spec note per ADR 0083 (his page `flow`), nav entry, English and Gujarati words, the day view drawn from `day.people[].blocks`.
2. The assignee's list on a screen. On the phone it changes a phone screen, which ADR 0083 does not cover: needs Nimish.
3. His "Work-flow history (Excel)" download is not built.

## Unverified

- Real stretches: staging's imported tickets have no `work_segment` rows, so the people panels are empty there until live work is logged.
- Load: one month is read per request; not timed on a full plant.

## Blocked

Nothing.
