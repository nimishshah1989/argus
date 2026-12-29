# 0347 — Chat inside the Desk: a Chat tab, not a second chat

Date: 29 Dec 2026 · Thread "Bring chat into the Desk". Nimish (29 Dec 05:57Z): "the whole aspect of chat getting into desk". On a call that morning the Desk was described as the place for every team member; Chat was a separate menu page, so a technician had to leave the Desk to talk. Nimish picked "Chat tab in the Desk" on a decision card (29 Dec 06:01Z) over a chat column beside the job list.

## Decision

1. **The Desk gets a Chat tab** (`/desk/chat`) between Team and Report, with the unread count of every chat as its badge. It draws the existing chat (`ChatView`, S71, ADR 0126) inside the Desk's frame, the way `/floor/chat` does on the floor (ADR 0163). There is no second chat system: same chats, same unread count, same rooms, files, voice and "Raise ticket".
2. **The Chat menu entry stays** for everyone, including Desk logins. A login that may not open the Desk is sent from `/desk/chat` to `/chat`.
3. **A ticket row with unread chat messages** (Open and Mine lists) shows a "2 new" pill beside its quick button; a tap opens that ticket's chat in the Desk's Chat tab. Rows of tickets with no unread messages show nothing (issues first). The map comes from the chat list the tab already reads (`ticketChats`), so no new route.
4. **A chat notification** tapped while the app is open on a Desk page opens the Desk's Chat tab; otherwise the Chat page, as before (ADR 0155).
5. **A message becomes a ticket** as it already does: "Raise ticket" under a machine chat message, for anyone with `tickets.raise` (ADR 0163). The raised ticket lands in its own chat.

## Why not a chat column beside the list

It squeezes the job list and the ticket page on laptops, phones would still need a tab, and it is a side panel, which Nimish's full-page rule (15 Dec) rules out.

## Consequences

- The Desk has seven tabs; on a 360 px phone each is about 51 px wide. Labels are one short word.
- The chat list is read every 15 s on every Desk page for the badge (shared cache with the Chat page): one small request per Desk login.
