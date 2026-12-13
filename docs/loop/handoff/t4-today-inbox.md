# Handoff: Today as one action inbox (#886 ticket 4, ADR 0072 decisions 1, 3 and 6)

Branch `claude/project-thread-om4cza-t4-today-inbox`, base `claude/project-thread-om4cza`. Wireframe S01-dashboard (approved 13-Dec-2026).

## What changed

- `apps/web/src/screens/v2/dashboard/inbox.ts` (new, pure): `nudgeItems` (Action Center board → `InboxItem`, good news left out, machine ids made codes, link opens the nudge in the Action Center drawer), `focusItems` (Team Focus actions with the month's notes → `unowned-action` / `decision` / `data-gap` for lane E), `byInbox` (`byStake`, `data-gap` last), `inboxOf(own, extra)` (the seam), `statusCounts`, `rowOf` (item → kit `DecisionData`). Tests in `inbox.test.ts`.
- `InboxCard.tsx` (new; not `Inbox.tsx`, which clashes by case with `inbox.ts`): the "What needs you now" card: status filter (Open, Acknowledged, Snoozed, Resolved, each with its count), the inbox as kit `DecisionRow`s, then the desk's tickets past their clock (the old needs-now table, now titled "Open tickets past their clock" with the card's heading as its own).
- `View.tsx`: verdict → strips → Breakdown overview cards → inbox → "All the numbers" (`ShowDetail`, closed) with every other card group, the costliest problems, the failing-faster list, both pictures and the machines table, in the old order. `DashboardView` takes an optional `extra: InboxItem[]`.
- `adapter.ts` / `model.ts` / `live.ts`: `DashboardModel.inbox`; the page now also reads the month's Team Focus notes (optional, same query key as Team Focus) so owners and statuses are right.
- Kit: `EngineTable` passes `headed` through to `DataTable`. Each row prints its size with its own unit ("48.1 h a month"). `DecisionRow`'s list-wide per-month word is left empty.
- i18n: `v2d.inbox.*` and `v2d.allNumbers` (English; Gujarati falls back, as the rest of the namespace).
- Coverage rows for S01, S02 and S17 are in `docs/design/v2/COVERAGE.md` (added on the seed `plan/t4-today-inbox-seed`), in `docs/design/v2/scope/dashboard.md` and in the PR body.

## Plan seed (`plan/t4-today-inbox-seed`, `Plan-base:` in the PR body)

- Kit `ui/v2/domain/decision-row.tsx`: the size line joins the per-month word and the money only when both are present, so no stray " · " (new kit test `decision-row.test.ts`).
- `dashboard.test.ts`: the verdict counts the inbox's open items in the wireframe's words ("3 things need you.", "1 thing needs you."), not the desk's tickets; the unread line only when neither the board nor the Team Focus figure was read; the page order now has "Down right now" and "Team load" after "What needs you now".
- `COVERAGE.md`: the S01, S02 and S17 rows.

## Built after the seed

- Verdict (`adapter.ts` `verdictOf`): counts the inbox's open items. `v2d.why.needs` says so.
- Side cards (`side-cards.ts` pure, `SideCards.tsx`, beside the inbox in a `v2-grid v2-grid-wide`):
  - "Down right now": open `stopped` tickets whose machine has not run again (the desk's own rule), longest down first (`components/liveDowntime.ts` `downNow`), code chip, cell, hours, link to the ticket on the desk; five rows, then "and N more on the desk". Off when `GET /state` could not be read.
  - "Team load": `teamFocusModel` over the same Team Focus figure and notes Team Focus reads: each owner's open actions and hours, the people takeaway (two or more owners), how many open actions have no owner, and the way to Team Focus. No "has room" and no "move N actions": there is no load rule and the live rebalance is null (ADR 0020).
  - "PM this week": not built. Its jobs due later in the week exist only in `GET /pm/calendar`, which neither Today nor Team Focus reads; PM jobs are raised on their due day (`pm-generate.ts`, horizon 0), so the open tickets hold none due after today.

## The seam for PR #892

`inboxOf(own, extra)` in `inbox.ts`, and `DashboardView`'s `extra` prop (→ `Inbox`'s `extra`). When `GET /api/v1/analytics/insights` lands, read its `inbox` array in `DashboardPage` (or in `dashboardFacts`) and pass it as `extra`. Items join the list in the same order; an id that appears twice keeps the page's own item. Kind labels exist for every `INBOX_KINDS` value. If the server sends `rupeesYear`, the row prints it ("₹ … a year"): the server must null it for roles that may not read money (`mayReadMoney`), because Today shows no money today.

## Decisions taken here (to confirm)

- Action Center and Team Focus routes are kept, not redirected: their writes (acknowledge, snooze, resolve, reopen, accept to a ticket; assign, status, owner, note) and tables (risk, people load, the month's actions) aren't covered by the inbox. Each inbox item opens its page.
- The Breakdown overview cards stay above the inbox, as in the wireframe's figure row. The other 12 cards and all charts are in "All the numbers".
- The needs-now ticket table stays visible, inside the inbox card, because the ticket isn't an `InboxKind`.
- Nudges have no hours or rupees, so they rank after every sized item (`byStake` puts unknown sizes last).

## Follow-up for a plan branch

- Done on the seed (see above).

## Not done (what must be decided)

- "PM this week" side card: needs Today to read `GET /pm/calendar` (one more request), or a server figure listing the week's PM jobs. Nimish to choose.
- "Down right now" footer ("8 at risk · 4 in PM · 106 running") not built: the risk count lives on the Action Center risk table, which Today does not read.
- Fix-first cards: the S01 wireframe has none; not added.

## Blocked

Nothing.

## Unverified

- The side cards' layout (`v2-grid-wide`, 1.6 : 1) at 1440×900 and on a phone: not seen in a browser.
- Not run in a browser; the e2e specs (`v2-dashboard-live.spec.ts`, `analytics.spec.ts`) weren't run. The heading and region "What needs you now" stay unique by design (the tickets table's label changed), but that was checked only in static markup.
