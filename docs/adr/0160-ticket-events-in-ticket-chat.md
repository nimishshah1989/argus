# 0160 — Ticket events in the ticket's chat, and its status on the chat

Date: 15 Dec 2026 · Thread "Make chat the floor's ticket tool". Follows ADR 0125 (it planned system lines) and ADR 0156 (chats on tickets). First step of Nimish's 15 Dec ask that chat become the floor's ticket interface ("based on the issue type the colour of the ticket changes within the chat ... from a ticketing stage that conversation starts getting logged there also"), relayed by the coordinator. Number from the coordinator's block 0160–0164.

## Decision

1. **Ticket events become lines in the ticket's chat.** Each ticket event (reported, started, paused, waiting, back, transferred, running, closed, escalated and the rest) is one `message` row of kind `system`, written at the event's own time, by the person who did it, carrying the event's note (the problem, a pause reason) cut to 280 characters, with `payload = {ticketEvent, eventSeq}` and `client_key = ticket-event:<seq>`, so it is written once. Field edits and tags are left out; the ticket page's History still shows them.
2. **Written when the chat exists.** A ticket listener (inside the ticket write) adds lines only for a ticket whose chat someone has opened; the first opening writes the events so far. A ticket nobody chats about costs nothing.
3. **Lines are not talk.** They do not count as unread, are not the list's last-message preview, send no push, and cannot be edited or withdrawn. The chat shows them as a centred line with the History dot colour, not as a bubble.
4. **The chat wears the ticket's status.** A ticket chat's summary carries `ticket {kind, status, running}`; Chat shows the Desk's status chip (stopped, running, support, in progress, waiting) plus closed and cancelled on its row and in its head. A general ticket that is open has no chip, as on the Desk.
5. **Live**: the listener cannot see its transaction commit, so it tells open streams 1.5 s later; a reader who asks earlier gets the line on the next event or the open chat's 30-second read.

## Not done here

- @name on a ticket chat tagging and notifying the person, with "Add to ticket" (next step; Nimish chose this on 15 Dec).
- Chat lines on the ticket page's History (the History already lists the events; chat messages stay in the "Team chat" card).
