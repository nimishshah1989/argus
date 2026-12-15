# 0156 — Chat on tickets and machines

Date: 15 Dec 2026 · Thread "Match Argus chat to Bhavin's chat tool". Follows ADR 0125 (it planned chats on work) and ADRs 0126–0129, 0155. Last step of Nimish's order for the rest of Chat, through the coordinator on 15 Dec. Number given by the coordinator.

## Context

- Migration 0017 already has `thread.kind` `ticket` and `machine`, with `ticket_id`/`machine_id` and one thread per ticket and per machine. No screen used them.
- Anyone at the plant may open a ticket or a machine page; the ticket detail route has no narrower read rule.

## Decision

1. **One chat per ticket and per machine, made on first use**: `PUT /api/v1/conversation/work/{ticket|machine}/:id` finds or makes it and returns its summary. An unknown id, or another plant's, is a 404. It needs `conversation.use` (the TV board and a shared phone with nobody acting are refused, and the page shows no card).
2. **Opening the chat joins it.** The card on the page starts closed, so looking at a ticket or machine writes nothing and adds no chat to the reader's list (a supervisor reads dozens of tickets a day). "Open the chat" makes the reader a member, so unread counts, ticks and phone push (ADR 0155) reach them from then on. A ticket or machine chat shows its whole history to anyone who joins, unlike a room, which shows a newcomer only what came after they joined.
3. **A mention brings someone in.** A ticket or machine chat may mention anyone active at the plant, who then joins it, so the mention and the push reach them. A room or direct chat still mentions only its members.
4. **Titles**: the ticket's reference or the machine's code, read through the tickets and plant modules' published reads. In Chat these chats sit under a new "Work" filter.
5. **Screens**: a "Team chat" card on a ticket (a title holding "ticket" would be a second region named like the desk's "Ticket" pane) and "Talk about this machine" on a machine, the same chat card as Chat's, on the ticket page under its history and on the machine page after its open work (the slot agreed with the machine-page thread).
6. **Members of any chat are visible to its own members** (`GET .../members`). Before, only rooms answered, so a direct chat could not show "Online" or who is typing (ADR 0129). Changing members stays rooms-only.

## Later

- System lines in a ticket's chat for its events (raised, started, closed), as ADR 0125 planned.
- PM chats (`kind = 'pm'`) when the PM screens want one.
