# 0128 — Chat live stream and the Delivered tick

Date: 15 Dec 2026 · Thread "Match Argus chat to Bhavin's chat tool". Follows ADR 0125 (it planned a live stream) and ADR 0126 (ticks were sent and read only). Nimish's order for the rest of Chat, through the coordinator on 15 Dec: live stream, then typing and online, then push, then chat on tickets and machines.

## Context

- Cosmos Chat delivers over a WebSocket and shows sent, delivered and read. Argus Chat polled every 5 seconds and had no "delivered".
- Argus runs one server process behind Caddy (infra/docker-compose.yml). Sign-in is a bearer token, which `EventSource` cannot send.

## Decision

1. **Server-sent events**, not WebSockets: `GET /api/v1/conversation/stream` stays open and sends `data: {"kind","threadId"}` lines. Each line holds ids only, never text; the phone reads the chat again through the ordinary routes, which apply every read rule. A comment line every 25 s keeps proxies from closing it. The web reads the stream with `fetch` (in `apps/web/src/data/stream.ts`) so the bearer header goes with it, and reopens it 5 s after a drop.
2. **Who hears what**: a write that changes a chat (a message, edit, withdrawal, read mark, delivered mark, member or announcement change, new room) tells that chat's members. Events are queued during the request and sent only after its transaction commits.
3. **In memory**, because there is one server process. The list of open streams lives in `conversation/live.ts`.
4. **Delivered**: migration 0062 adds `thread_member.last_delivered_seq`. `PUT /conversation/delivered` moves it to each chat's newest message for the caller; the Chat screen calls it when it opens and when the stream reports a new message. A message carries `deliveredTo`. Ticks are sent, delivered (every other phone has it), read by some, read by all.
5. **Polling stays as the safety net**: 30 s for an open chat and 60 s for the list while the stream is up, and 5 s and 15 s while it is down.

## Later

- A second server process needs Postgres `LISTEN/NOTIFY` between processes; `publish` is the one place to change.
- Typing and online status ride on this stream (next step); phone push for closed screens is the step after.

## Rejected

- **WebSockets**: a second protocol through Caddy and the server for traffic that only flows one way; the writes stay ordinary HTTP.
- **Text on the stream**: it would be a second read path to keep in step with the read rules.
