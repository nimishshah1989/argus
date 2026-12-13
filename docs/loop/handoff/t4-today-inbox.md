# Handoff: Today as one action inbox (#886 ticket 4, ADR 0069 decisions 1, 3 and 6)

Branch `claude/project-thread-om4cza-t4-today-inbox`, base `claude/project-thread-om4cza`. Wireframe S01-dashboard (approved 13-Dec-2026).

## What changed

- `apps/web/src/screens/v2/dashboard/inbox.ts` (new, pure): `nudgeItems` (Action Center board → `InboxItem`, good news left out, machine ids made codes, link opens the nudge in the Action Center drawer), `focusItems` (Team Focus actions with the month's notes → `unowned-action` / `decision` / `data-gap` for lane E), `byInbox` (`byStake`, `data-gap` last), `inboxOf(own, extra)` (the seam), `statusCounts`, `rowOf` (item → kit `DecisionData`). Tests in `inbox.test.ts`.
- `InboxCard.tsx` (new; not `Inbox.tsx`, which clashes by case with `inbox.ts`): the "What needs you now" card: status filter (Open, Acknowledged, Snoozed, Resolved, each with its count), the inbox as kit `DecisionRow`s, then the desk's tickets past their clock (the old needs-now table, now titled "Open tickets past their clock" with the card's heading as its own).
- `View.tsx`: verdict → strips → Breakdown overview cards → inbox → "All the numbers" (`ShowDetail`, closed) with every other card group, the costliest problems, the failing-faster list, both pictures and the machines table, in the old order. `DashboardView` takes an optional `extra: InboxItem[]`.
- `adapter.ts` / `model.ts` / `live.ts`: `DashboardModel.inbox`; the page now also reads the month's Team Focus notes (optional, same query key as Team Focus) so owners and statuses are right.
- Kit: `EngineTable` passes `headed` through to `DataTable`. Each row prints its size with its own unit ("48.1 h a month"). `DecisionRow`'s list-wide per-month word is left empty.
- i18n: `v2d.inbox.*` and `v2d.allNumbers` (English; Gujarati falls back, as the rest of the namespace).
- Coverage rows for S01, S02 and S17 are in `docs/design/v2/scope/dashboard.md` and in the PR body. `docs/design/v2/COVERAGE.md` is protected: loop-guard refused it on a build branch, so the edit there was reverted. A plan branch should copy the section into it.

## The seam for PR #892

`inboxOf(own, extra)` in `inbox.ts`, and `DashboardView`'s `extra` prop (→ `Inbox`'s `extra`). When `GET /api/v1/analytics/insights` lands, read its `inbox` array in `DashboardPage` (or in `dashboardFacts`) and pass it as `extra`. Items join the list in the same order; an id that appears twice keeps the page's own item. Kind labels exist for every `INBOX_KINDS` value. If the server sends `rupeesYear`, the row prints it ("₹ … a year"): the server must null it for roles that may not read money (`mayReadMoney`), because Today shows no money today.

## Decisions taken here (to confirm)

- Action Center and Team Focus routes are kept, not redirected: their writes (acknowledge, snooze, resolve, reopen, accept to a ticket; assign, status, owner, note) and tables (risk, people load, the month's actions) aren't covered by the inbox. Each inbox item opens its page.
- The Breakdown overview cards stay above the inbox, as in the wireframe's figure row. The other 12 cards and all charts are in "All the numbers".
- The needs-now ticket table stays visible, inside the inbox card, because the ticket isn't an `InboxKind`.
- Nudges have no hours or rupees, so they rank after every sized item (`byStake` puts unknown sizes last).

## Follow-up for a plan branch

- `ui/v2/domain/decision-row.tsx` is protected. It always prints `{perMonth} · {money}`, so an inbox row prints a stray " · " after its size, and a row with no size prints only " · ". The fix is to join only the non-empty parts. Loop-guard refused it on this build branch.

## Not done (what must be decided)

- Team load side card, "Down right now" and "PM this week" side cards (wireframe aside): not built here. Team load is still on Team Focus.
- Fix-first cards: the S01 wireframe has none; not added.
- The verdict still counts the desk's needs-now tickets, not inbox items ("5 things need you" in the wireframe).

## Blocked

Nothing.

## Unverified

- Not run in a browser; the e2e specs (`v2-dashboard-live.spec.ts`, `analytics.spec.ts`) weren't run. The heading and region "What needs you now" stay unique by design (the tickets table's label changed), but that was checked only in static markup.
