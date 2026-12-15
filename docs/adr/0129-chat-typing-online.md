# 0129 — Chat typing and online status

Date: 15 Dec 2026 · Thread "Match Argus chat to Bhavin's chat tool". Follows ADR 0128 (the live stream). Second step of Nimish's order for the rest of Chat, through the coordinator on 15 Dec: live stream, typing and online, push, chat on tickets and machines.

## Context

- Cosmos Chat lists typing and online status on its roadmap. Argus Chat has a live stream (ADR 0128) that carries ids only.

## Decision

1. **Nothing is stored.** Typing and online live only in the server's memory and on the stream; no migration, no table.
2. **Typing**: `PUT /api/v1/conversation/threads/:id/typing` tells the chat's other members' open screens `{"kind":"typing","threadId","personId"}`. Only someone who may post in the chat may say it (a non-member gets 404, a reader of an announcement room 403). The phone sends it at most every 3 s while keys are pressed, never while editing an old message. The mark shows for 6 s after the last one, and goes when the chat's next message arrives. It shows under the chat's name ("Name is typing…") and on the chat's row ("typing…").
3. **Online** means at least one Chat screen of that person is open now. The first screen opening and the last one closing tell every open screen of the plant `{"kind":"online","personId"}`; screens then read `GET /api/v1/conversation/online` (the plant's people with Chat open). A direct chat shows "Online" under the other person's name. No "last seen" is kept.
4. Both need `conversation.use`, like every chat route; the TV board is refused.

## Rejected

- **"Last seen" times**: a stored trail of when each person had Chat open, which the plant never asked for.
- **Online only for people who share a chat**: anyone may start a direct chat with anyone (ADR 0126), so the list would differ only in who has not been messaged yet.
