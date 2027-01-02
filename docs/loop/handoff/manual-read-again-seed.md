# Read a manual again, keeping words and checks (2 Jan 2027)

Why: PR 1376's second reader (Tesseract psm 11) clears most unsure alarm codes, but only on a manual read after it.
On Cosmos 61 of 141 alarm cards stay blocked as `codes_unsure`; re-saving words re-cuts rows from the stored pages and
does not read them again. ADR 0473. Plan seed `plan/manual-read-again-seed`: `apps/server/test/manual-read-again.test.ts`,
`apps/web/src/screens/v2/manual/read-again.test.ts`, reply-contract count 405 -> 406.

## Build

- `POST /api/v1/manuals/:id/read-again` (`manuals/read-again.ts`, `startReadAgain`): manage only; 409 when the server
  has no reader, the manual is not ready/replaced, has no stored pages (text PDF) or is being read again. Resets
  `pages_read` to 0 and queues `document.read` with `again: true` in the same transaction.
- `reading-jobs.ts`: with `again`, the manual must be ready (stays in use); pages go through `storePagesKeepingChecks`
  (a checked page keeps its text and check); a slow page keeps its earlier reading; "unreadable" ends the reading
  and keeps everything; the last batch cuts rows with `replaceChunks` (hidden rows and checked cards kept), sets
  `pages_read = pages` and queues vectors.
- `readingAgain` on the manual contract = ready, not replaced, has stored pages, `pages_read < pages`. No migration.
- Screen: "Read again" panel at the bottom of the manual's page (`ReadAgain.tsx`), progress in the facts line, polls
  every 10 s while reading again. Needs Nimish's screen approval (screenshots on the thread).
- Checks: new tests pass; `manual-library`, `manual-slow-pages`, reply-contract pass; typecheck 0; eslint 0 errors.
- After release: press Read again on FMH-500 Troubleshooting on Cosmos (~40-65 min, then ~20 min vectors), then count
  cards by status (was 61 blocked codes_unsure, 33 zero-step).
