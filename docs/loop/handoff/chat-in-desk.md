# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-29 · **By:** project thread "Bring chat into the Desk" · **Branch:** claude/project-thread-a703al

## This PR: Chat only inside the Desk (ADR 0347 amended; Nimish 29 Dec 09:10Z)

- nav.ts: no Chat rail entry for a Desk login (or an unknown role); `useNav` puts the unread chat count on the Desk
  entry (`NavItem.count`, badge drawn by the kit rail, aria-hidden so the link's name stays "Desk").
- chat/View.tsx `ChatRoute`: a Desk login on `/chat` is sent to `/desk/chat` with its `?chat=`. Pushes, old links and
  chatHref (Raise ticket from a Desk page) all land in the Desk. Operators keep `/floor/chat` and the Chat entry.
- sw.ts: the window-address rule from PR 1212 is removed (the redirect covers it).
- Seed `plan/desk-chat-only-seed`: ADR amendment, kit rail badge (shell.tsx/css), rail pins in nav/menu-questions
  tests, e2e v2-shell, gallery desk-order, board-settings-shell, board-settings-order-tree, v2-shell.

## Unverified

- Full e2e not run locally (no Docker); gallery desk/board/shell specs pass locally.
