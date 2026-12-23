# Handoff: clock-left-running note in WhatsApp and the PDF (23 Dec 2026)

- Asked by the coordinator after PR 1158, so that all four places agree: the ticket page, the machine page, the WhatsApp text and the ticket PDF.
- `workedLine` and `LEFT_RUNNING_NOTE` (packages/shared/src/work-clock.ts) write "Name (Role) 1 d 3 h, includes a clock left running over 12 h". When any person carries the note, the people are joined with "; ".
- WhatsApp: `PersonLine.ranOn` (from `peopleOf`) goes through `shareStoryOf` to `ShareStory.people[].ranOn`. PDF: `ticketStory` sets `ranOn` when one of that person's own segments ran over 12 h.
- Stored minutes are not changed.
- Checked:
  - `packages/shared/test/clock-note-share.test.ts`
  - `apps/web/src/screens/v2/ticket/share-clock-note.test.ts`
  - `apps/server/test/clock-note-pdf.test.ts` (real Postgres; the clock ran overnight, then the ticket was closed)
  - fast suite, typecheck, lint
- Not checked: Bhaven's live demo (needs a sign-in); real phones.
