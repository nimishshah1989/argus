# 0127 — Announcement rooms: only the room's admins post

Date: 15 Dec 2026 · Thread "Match Argus chat to Bhavin's chat tool". Follows ADR 0126 (rooms and direct chats). Nimish chose on 15 Dec (07:01 UTC card, "Ship now, rest follows") to build announcement rooms after the Chat screen.

## Context

- Cosmos Chat v0.2 has announcement-only groups: authorised posters write, everyone else reads (summary §3 and §4).
- ADR 0126 left this out because it needs one fact stored on the room.

## Decision

1. **One column**, `thread.announce` (migration 0061), false by default. A CHECK keeps it to rooms; a direct chat is never one.
2. **Who posts**: in an announcement room only those who may manage the room post. That means its `admin` members and holders of `conversation.manage`. Others get 403 on text and on files. They still read, get unread counts and read ticks, and can mute.
3. **Who sets it**: the admin making the room ticks "Announcements only". Afterwards a room manager can switch it with `PUT /conversation/threads/:id/announce`. The switch is audited with the ids and the new value.
4. **The screen** tells a reader why there is no message box ("Only the room's admins post here") and marks the room in the list.

## Rejected

- **A separate poster list per room.** Bhavin's rule is "authorised posters", and room admins already are that list; another list would be a second way to say the same thing.
- **A new thread kind `announcement`.** A room can change its mind; switching a column is simpler than changing a kind that other rules (`direct_key`, the members' list) depend on.
