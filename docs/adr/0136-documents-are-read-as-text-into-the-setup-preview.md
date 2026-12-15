# 0136 — A PDF is read as text into the setup preview; nothing it says is loaded unseen

Date: 14 Dec 2026 · Decided by: Nimish (project chat, 14 Dec 17:22Z: setup "should have capabilities to at least read like Google Drives of PDFs, machines, documents that it can study and then extract information"). Amends ADR 0007 in one point: reading documents during onboarding is built now, not at M5. Every other rule of ADR 0007 stands.

## Context

- ADR 0135 (point 10) said a document comes through the same preview as a template file. This is how.
- ADR 0007 allows text only (no photos, no scanned pages), removes the names and phone numbers of the plant's people before anything is sent, needs the plant's written consent (`ai.consent`), a monthly limit, and in production a filed data-protection record.
- A model asked to fill a table can write a row the document never held. For a machine register that is worse than an empty table.

## Decision

1. **Our server reads the PDF's text, page by page** (`unpdf`, MIT). The file itself is never sent anywhere. A PDF with no text (a scan) is refused in words; reading pictures stays forbidden.
2. **Only the page text goes to the model, through the existing `ai.suggest` job**, as a second feature (`setup_read`). So consent, the monthly limit, the redaction of names and phones, the audit row and the cost record are the ones ADR 0007 already set, not copies.
3. **Every value must be found on the page it claims.** The answer is rows of cells, each row naming its page. A value that is not in that page's text is dropped, a column that is not in the template is dropped, and the person is told how many values were left out.
4. **Then it is an ordinary upload.** The checked rows go through the same preview and the same Load as a template file (ADR 0135 points 5 to 7), with one more column: the page. Nothing is written to the plant until an admin presses Load.
5. **Never the People list.** A list of people is personal data, and redaction would remove the very names the list is for. People come from the template.
6. **Limits:** 10 pages, 60,000 characters, 5 MB per document. A longer document is refused with the limit stated, not cut silently.
7. **Offered only where it can work.** The setup page says whether reading is on, and if not, why: no AI key, consent not recorded, no monthly limit, or (production) no data-protection record. Without a real key the page stays off: the stand-in provider used in tests would invent an answer.
8. **The page text is kept only until it is read**, then emptied, like an applied upload.
9. **Google Drive is not built.** It would be the same flow with another way in (pick a file, we fetch it, steps 1 to 4). It needs a Google sign-in and a consent screen per company, which no part of the repository has today.

## Consequences

- `imports` may call `ai` (`manifest.ts`); `ai_suggestion` accepts the subject `import_batch`.
- A feature may ask for a longer answer and a longer wait than a diagnosis (`AiFeature.limits`); the monthly limit counts the larger answer.
- Not verified against the real model in this change (no key in the build environment): how well it reads a real machine list, how long it takes, and that the provider accepts the answer shape. The tests cover everything around the call.
