# 0155 — Chat phone push

Date: 15 Dec 2026 · Thread "Match Argus chat to Bhavin's chat tool". Follows ADR 0128 (live stream) and ADR 0129 (online). Third step of Nimish's order for the rest of Chat, through the coordinator on 15 Dec: live stream, typing and online, push, chat on tickets and machines. Number given by the coordinator (the thread's block 0125-0129 is used up).

## Context

- Cosmos Chat lists push on its roadmap. Argus already sends web push for tickets through the notifications module (`notify`: one row per person, queued on `notify.send`, retried, swept).
- An open Chat screen hears the live stream; a closed one hears nothing until it is opened.

## Decision

1. A new message, text or attachment, calls `notify` with kind `chat.message` in the same transaction that saved it, so an unsaved message tells nobody.
2. **Who**: the chat's other members who have no Chat screen open now (ADR 0129's online list) and have not muted the chat. A mention reaches a member who muted it.
3. **What it says**: "New chat message" and nothing else: no text, no sender, no chat name, because a lock screen is seen by anyone nearby. Tapping it opens `/chat`, where the chat is at the top with its unread count.
4. **How often**: at most one push per chat per person per minute (`dedupe_key = chat:<thread>:<minute>`), so a busy room does not ring a phone for every line.
5. No migration: the `notification` table already holds any kind with ids only.

## Rejected

- **The text or sender in the push**: shows on a locked phone on the shop floor.
- **A push for every message**: a room of 30 talking during a breakdown would ring each phone dozens of times.
- **Opening the exact chat on tap**: the notification row has no thread id, and adding one needs a migration to the notifications table for a small gain; the chat is already first in the list.
