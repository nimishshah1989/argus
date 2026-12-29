# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-29 · **By:** project thread "Bring chat into the Desk" · **Branch:** claude/project-thread-a703al

## This PR: Chat tab inside the Desk (ADR 0347, Nimish's card 29 Dec 06:01Z)

- `/desk/chat` (desk/chat-page.tsx, lazy) draws the existing `ChatView` in the Desk frame; non-Desk logins go to `/chat`.
- Tab bar: Chat between Team and Report, badge = unread across all chats (`useChatUnread`, shared `THREADS_KEY` cache).
- Ticket rows (Open, Mine): "N new" pill beside the quick button while the ticket's chat has unread messages; opens
  `/desk/chat?chat=<thread>`. Map from `ticketChats` (chat/model.ts) via `TicketChatsProvider` in `DeskFrame`.
- sw.ts: a chat push tapped while the open window is on a `/desk` page navigates to `/desk/chat`.
- Seed `plan/desk-chat-seed`: ADR 0347, RESERVED row, Desk scope row, tab-list pins in desk-lists.spec + gallery desk-order.

## Unverified

- e2e and gallery not run locally (no Docker here); CI is the check.
