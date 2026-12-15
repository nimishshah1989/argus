# Handoff — T9, conversation on work (14 Dec 2026)

**Thread:** "Build chat on work items" · **Branch:** claude/project-thread-j5m99a · **Numbers:** migrations 0060–0064, ADRs 0125–0129 (used: 0060, 0125)

## Done

- Migration `0060_conversation_files_direct.sql` and its revert (ADR 0125): a shared photo or document keeps its bytes in its `file` row (10 MB), `file.name`, thread kind `direct` with `direct_key`, and an erasure trigger for file names. No new table.
- ADR 0125: where the bytes live, the allowed file types, who reads a thread, system lines, delivery (push, a live stream, read on open; not end-to-end encrypted, not peer-to-peer), retention, audited withdrawals and export.
- `packages/shared/src/work-model.ts`: `direct` in `THREAD_KINDS`, the attachment limits, `directKey`, and the shape of `message.payload`.

## Next (this thread)

1. `files` module: the type check by first bytes and the attachment reads and writes; `conversation` module: threads on tickets and machines, messages, mentions, read markers, unread counts, the read rule.
2. System lines from ticket events; push through `notifications`.
3. Rooms and direct conversations; retention job, withdrawals, export.
4. The live stream and the phone's offline queue; then the screens.

## For other threads

- A test that reverts 0017 or 0013 must now revert 0060 first (work-foundation, m4b-schema and migration-runner already do).
- PM threads wait for an export from the `pm` module (`pmThreadFacts`); asked in the PM thread.
- The machine page slot is agreed in the thread "Open machines in one click".

## Unverified

- Bhavin's chat source (arrives 15 Dec); the storage estimate in ADR 0125; nothing load-tested.
