# 0161 — @name on a ticket's chat

Date: 15 Dec 2026 · Thread "Make chat the floor's ticket tool". Follows ADR 0156 (a mention in a work chat brings the person in) and ADR 0160. Nimish's 15 Dec ask: "someone can tag within the chat ... using @ the name of the person ... so that those people automatically get tagged to that ticket". His decision card the same day: "Tag, with one-tap Add to ticket" (tag and notify; never auto-assign). Number from this thread's block 0160–0164.

## Decision

1. **A ticket or machine chat can name anyone at the plant.** The composer's @ list is the chat's members, then everyone else active at the plant. Before this, the screen offered only members, although the server (ADR 0156) already accepted anyone. A person named joins the chat and gets a push even if they muted it (ADR 0155).
2. **The named person gets one tap onto the ticket.** Under a message that names them, the reader sees "Take the ticket" on an open ticket or "Join the ticket" on a working or waiting one. The tap runs the ticket's own Start or Join command, so every existing rule still holds (who may work, lockout confirmation, one lead). A refusal shows "Open the ticket" to finish there.
3. **Nobody is put on a ticket by being named.** The existing ticket rules let a person join only as themselves: no command adds someone else to the crew. So "Add to ticket" is the named person's own tap, not the writer's. Assigning someone else stays where it is today (a pause with "assign to", a handover, the Action Center).
4. **The chat knows who is on the ticket.** A ticket chat's summary carries `ticket.onIt` (the lead and the crew still on it), so the button disappears once the person is on the ticket. Taking or joining also shows as a line in the chat (ADR 0160).

## Later

- If Nimish wants a supervisor to put someone else on a ticket from chat, that needs a new ticket command and its rule, decided with him first.
