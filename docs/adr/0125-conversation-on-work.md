# 0125 — Conversation on work: where the bytes live, who reads, how it is delivered

Date: 14 Dec 2026 · Proposed in the thread "Build chat on work items" (T9 of the 14 Dec build); takes effect when the PR that adds it merges. Nimish asked on 14 Dec for conversation inside Argus, attached to the work, with no WhatsApp dependency, and for groups made only by an admin.

## Context

- ADR 0082 gave conversation its tables (`thread`, `message`, `thread_member`, `file.message_id`) and left to this module: the file types, the retention period, and the shape of `message.payload`.
- Checked in the code before deciding:
  - **There is no live transport.** No WebSocket, no server-sent events. Screens read again every 30 seconds, and the only thing the server sends on its own is a web push (`notifications`).
  - **There is no file store.** `ObjectStore` has a local-disk adapter that nothing calls, `filesDir` is read by no route, and staging is one instance running containers. The only files kept today are logos, in their `file` row (0011, 256 KB).
  - Sign-in is a bearer token in a header, so the browser's `EventSource` cannot be used; a streamed `fetch` can.
  - `contributeTicketListener` already lets a module react inside a ticket write's transaction.
- Bhavin's chat was seen only on screen (14 Dec transcript, 36:05 to 37:10). Its source arrives on 15 Dec. What he said: like WhatsApp, on the employee login, photos and office files, no drawing files, groups made only by an admin.

## Decision

1. **Bytes live in the `file` row** (`content`), for a photo or a document shared in a conversation. The database refuses more than 10 MB for either kind (migration 0060); the `files` module is stricter for a photo, at 5 MB (decision 2). Database backups then cover them, a redeploy cannot lose them, and row security keeps them inside the plant. The key is `db:thread/<thread>/<file>`, after the logo's `db:logo/…`. This is a decision for today's size, not for ever: see Consequences.
2. **Allowed files, decided by the first bytes and not by the name or the declared type:** JPEG, PNG, WebP (kind `photo`, 5 MB); PDF, and Word, Excel and PowerPoint in both the current (`.docx`, `.xlsx`, `.pptx`) and the old (`.doc`, `.xls`, `.ppt`) format (kind `document`, 10 MB). Everything else is refused, which covers drawing files (`.dwg`, `.dxf`), archives, programs and macro-enabled office files. A document is always sent as a download, never opened in the page. The rule lives in the `files` module.
3. **`file.name`** keeps the sender's file name (120 characters). Erasing a person replaces their name in file names, as 0017 does in message bodies.
4. **A direct conversation is a thread of kind `direct`** with `direct_key`, the two person ids in order, unique per plant. A room stays kind `room`, made by an admin only. Both use the same tables and the same routes as threads on work.
5. **Who reads and writes a thread** (one rule in `@uptimo/domain`, used by every route):
   - on a ticket: its crew, lead, assignee and the person who raised it; a supervisor of the ticket's cell (a supervisor login with no cell counts for every cell); head, plant head and admin;
   - on a machine or a planned PM: technicians, the supervisor of that cell, head, plant head and admin; an operator whose login is in that cell;
   - a room or a direct conversation: its members only;
   - anyone who was mentioned in a thread on work becomes a member of it and can read it from then on;
   - the TV board login reads nothing. A shared phone reads and writes only as the person acting on it.
6. **`message.payload`** has one shape, in `work-model.ts`: `mentions` (person ids) on a text message; `event`, `eventSeq`, `actorPersonId` and `reason` on a system line. Ids and codes only, never a name.
7. **Ticket events become system lines** through a ticket listener, in the ticket's own transaction: raised, started, paused (with its reason code), resumed, closed, cancelled, reopened. Waiting for a spare is not an event of its own: it is a pause with reason code `spare`. Each event is written once (`client_key` = `ticket-event:<seq>`). A failure in the listener never fails the ticket write (it runs inside a savepoint); the mirror writes every event the thread is missing, so the next ticket write or the next opening of the thread catches up.
8. **Delivery, stated plainly.** A message goes from the phone to our server over HTTPS and is stored in Postgres, where the server can read it. It is **not end-to-end encrypted and not peer-to-peer** (ADR 0082 rejected that: search, erasure, audit and export need the server to read a message). Other phones learn of it three ways:
   - a web push through the existing `notifications` module: one push per person per thread until they read it, and always one for a mention;
   - a live stream (`GET /api/v1/conversation/stream`, server-sent events over a streamed `fetch`), fed by Postgres `LISTEN/NOTIFY`, which carries ids only and works with more than one server;
   - a read on open and on reconnect (`after=<seq>`), which is what makes the first two safe to lose.
     The phone keeps unsent messages in its offline queue and sends them with a `clientKey`; the server stores a repeated key once.
9. **Retention is a setting per company** (`conversation_retention_days`, default 365, 30 to 3650). A nightly job withdraws older messages: the text, the payload and the attachment bytes are removed, the empty row stays so numbering and unread counts hold. Tickets, reports and their audit trail are untouched.
10. **A delete is a withdrawal and is audited.** The author within 15 minutes, or an admin at any time, withdraws a message; the audit line records who and which message, never the text. **Export** of one thread (admin, head, plant head) is a JSON file of its messages and is audited too.

## Rejected

- **Files on the instance's disk.** In no backup, lost when the instance is replaced, and invisible to row security.
- **S3 tonight.** It is the right home once volume grows, but it needs a bucket, a role and a `terraform apply` that only Nimish can run. The `file` row already separates "where the bytes are" (`s3_key`) from the rest, so moving later is one adapter and a copy job, with no change to any route's contract.
- **Polling only.** A conversation that updates every 30 seconds is not a conversation.
- **WebSocket.** Two-way framing is not needed (writes are ordinary POSTs with idempotency), and it would be a second auth path.
- **One push per message.** A busy thread would train people to mute the app.
- **Deleting message rows at retention.** The app role cannot delete a message (0017), and a hole in `seq` would break unread counts.
- **Mentioning someone who cannot read, with no effect.** The person would get a push for a message they cannot open.

## Consequences

- Attachments grow the database. At Cosmos's size (a few hundred photos a month, each cut to about 300 KB on the phone) that is roughly 0.1 GB a month. **Move to S3 before the attachments pass 20 GB or before a second large customer**, whichever comes first. Not measured: the figure is an estimate from the phone app's 349 breakdowns in seven weeks.
- A push for a thread that is not on a ticket opens the app, not the thread: `notification` links only to a ticket. Good enough until rooms are in daily use.
- Reverting 0060 needs it reverted before 0017 and 0013 (it changes `thread` and adds a trigger on `person.erasure_hash`). The three tests that revert those files now revert 0060 first.
- `docs/DATA-MAP.md`: `file` gains the name and the stored bytes of shared files; message retention is now decided.

## Unverified

- Bhavin's chat source has not been seen. Rooms and direct conversations are built on what the transcript says; when the source arrives, differences are handled as changes to this ADR.
- No load test. One `LISTEN` connection per server process and an in-memory list of open streams; fine for one plant, not measured beyond it.
- The storage estimate above.
