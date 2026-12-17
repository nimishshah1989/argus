# 0163 — Chat on the floor phone, and raising a ticket from a message

Date: 15 Dec 2026 · Thread "Make chat the floor's ticket tool". Follows ADRs 0156, 0160–0162. Nimish asked on 15 Dec (16:31Z) for chat to become part of the floor team: a chat option on the floor, and a ticket raised from chat. Number from this thread's block 0160–0164. The floor phone flow is a locked flow, so this PR merges only after Nimish's own yes on its screenshots.

## Decision

1. **A Chat tab on the floor phone** (`/floor/chat`), after the existing tabs, for operators and maintenance. It is the same Chat screen as the desk (`ChatView`) inside the floor frame; no second chat. Without a role (the holdout default) the tabs stay Report and My complaints.
2. **Start a chat about a machine**: the Start card gains "About a machine", which opens (or joins) that machine's work chat (ADR 0156).
3. **Raise ticket from a message**: in a machine chat, under a message, a person who may report ("Raise ticket") picks "Machine has stopped" or "Running, needs support", the same two kinds as the floor report. The message text becomes the problem. The ticket is raised through the normal raise command (same rules, same idempotency, "Already reported" if one is open), its chat is opened, and the screen moves to it, where the "Reported" line and the status chip appear (ADR 0160).
4. `?chat=<id>` on the Chat route opens that chat, also when it changes on the same page.

## Not done here

- Raising from a room or direct chat (no machine there to raise on).
- Voice in the composer (next step).
