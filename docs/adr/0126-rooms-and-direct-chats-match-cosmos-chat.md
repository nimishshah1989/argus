# 0126 — Rooms and direct chats: the rules of Bhavin's Cosmos Chat, kept in Argus's tables

Date: 15 Dec 2026 · Thread "Match Argus chat to Bhavin's chat tool". Follows ADR 0125 (conversation on work).

## Context

- Bhavin's Cosmos Chat v0.2 arrived on 15 Dec as source and a two-page summary. It is a WhatsApp-style chat on Cloudflare: one group, one announcement room, one-to-one chats, ticks, photos and office files, files expire after a month. Its business rules (summary §4): only admins create groups; new members see messages only from the day they join; anyone can message anyone one-to-one; announcement groups only for authorised posters.
- Argus main had only the schema step (migration 0060); no conversation route existed. Tables `thread`, `message`, `thread_member` (0017) and `thread.direct_key` (0060) already hold everything below, so this needs no migration.

## Decision

1. **Two capabilities**, module `conversation` on the access map: `conversation.use` (every role but the TV board) and `conversation.manage` (admin: make rooms, change any room's members). A plant can move either on the Access screen.
2. **A room** is made by a holder of `conversation.manage`, who becomes its `admin` member. Its admins and holders of `conversation.manage` add and remove people. A room's members see its member list.
3. **A newcomer reads from the moment they joined**: messages older than their `thread_member.created_at` are not served, and do not count as unread. This is Bhavin's rule, kept with no new column.
4. **A direct chat** is opened by either person (`PUT /conversation/direct/:personId`) and made once per pair by the unique `direct_key`. Its title is the other person's name, worked out for each reader.
5. **A thread you are not in does not exist for you**: every route answers 404, not 403, so ids cannot be probed.
6. **Ticks** come from read markers: each message carries `readBy` (other members whose marker has passed it) and `recipients` (other members). The screen draws one tick when none, two when some, blue when all. Bhavin's separate "delivered" state needs the live stream of ADR 0125; until then Argus shows sent and read.
7. **Edit** by the author within 15 minutes, marked `edited`. **Withdraw** by the author within 15 minutes or by an admin at any time; the row stays blanked and the audit line names the message id, never its text.
8. **Mentions** are person ids of the chat's own members, at most 20; anyone else is refused (422).

## Not in this step

- Announcement-only rooms need one column on `thread`; that migration comes with the screens step, with its revert and the runner's artifact check.
- Photos and files (the `files` module's first-byte check of ADR 0125), the live stream, push, typing and online status, forwarding, multi-photo send.
- Chat on tickets and machines (ADR 0125's read rule for work threads).

## Rejected

- **Copying Cosmos Chat's Worker and Durable Object.** A second login, a second database and a second set of users; Argus already has the plant's people, roles and row security.
- **File expiry after one month** (Bhavin). ADR 0125's per-company retention setting stays; a plant can set it to 30 days.
