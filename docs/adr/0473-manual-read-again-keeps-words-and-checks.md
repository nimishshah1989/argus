# 0473 — A manual can be read again, keeping the plant's words and a person's checks

Date: 2 Jan 2027 · Decided by: the project coordinator (project thread, 2 Jan 2027 10:52 UTC: "Go ahead and build
'Read again', keeping plant words and page checks"), following Nimish's standing asks "finish everything and get it
live on cosmos" (2 Jan 02:07 UTC) and "do the needful to get the entire manual feature activated on cosmos" (1 Jan
13:45 UTC). The button itself still goes to Nimish for the usual screen approval. Builds on ADR 0166 and ADR 0167.

## Context

A manual's pages are read once, when it is uploaded. The second reader (Tesseract) checks the first reader's codes;
a code only one reader saw is stored as unsure on its page, and an alarm row on that page gets a repair card that is
blocked as `codes_unsure` (ADR 0167). The second reader's own text is not stored, only the codes it agreed on.

PR 1376 made the second reader far better on alarm tables (page segmentation mode 11 instead of 3: on the live
FMH-500 manual it found 57 of 58 unsure alarm numbers instead of 0). But a manual read before it keeps its old unsure
codes: cutting the rows again (saving the plant's words) reuses the stored pages. On Cosmos 61 of 141 alarm cards
stay blocked for this reason. Uploading the manual again would read it afresh but lose the plant's words, the pages a
person checked or typed in, the rows a person hid from mechanics and the repair cards a person checked.

## Decision

1. **"Read again" on the manual's own page**, for the maintenance head and admin (`manuals.manage`):
   `POST /api/v1/manuals/:id/read-again`. It is refused (409) when the server has no reader, when the manual was never
   read by the reader (a text PDF has no pages to read again), when it is not ready, is replaced, or is being read
   again already. The manual shows `scanned` (it has stored pages), so the button is offered only where it can work.
2. **The manual stays in use while it is read.** Its status stays `ready`; mechanics keep its current rows, search and
   cards. Progress is `pagesRead` counted from 0 again, and the manual shows `readingAgain: true` (a ready manual with
   stored pages and fewer pages read than it has). No new column: a reading that ends always sets `pagesRead` to the
   page count.
3. **A person's work is kept.**
   - The plant's words are not touched.
   - A page a person checked (`status = 'checked'`, with or without typed text) keeps its text and its check; the new
     reading of that page is dropped. Every other page takes the new reading, with its codes, unsure codes and status.
   - A page the reader cannot read in its time keeps the page as it was read before. If the reader refuses the file as
     a whole, the reading again ends there and the rows are cut from the pages as they now are. A reading again never
     blanks a page and never marks the manual failed; if no row can be cut at all, the earlier rows stay.
   - At the end the rows are cut again the way saving the words cuts them (`replaceChunks`): rows hidden from
     mechanics stay hidden and a repair card a person checked keeps its checks when its words did not change. Vectors
     are rebuilt as after any cut.
4. **Same jobs, same limits.** The pages go through the same `document.read` queue with `again: true` on the job, so
   the reader's memory and CPU caps, the one-manual-at-a-time rule, retries and resuming after a release all apply.

## Consequences

- The 61 blocked cards on the live FMH-500 manual can be unblocked by pressing a button in the app, with no re-upload, no hand-made database change and no migration.
- A reading again of a 90-page manual takes about as long as the first reading (roughly 40 to 65 minutes on Cosmos,
  measured at 1.4 to 2.3 pages a minute) and then about 20 minutes of vectors, during which meaning search is partial,
  as after saving the words.
- If the reader changes the text of a page nobody checked, a repair card checked on that page starts again unchecked,
  as after any change of its words (ADR 0167). That is intended: the check was for the old words.
- Rejected: a new `document.read_again_at` column (a schema change for a state the page count already gives);
  setting the status back to `reading` (it hides the manual from mechanics for an hour); re-uploading (loses a
  person's work).
