# Handoff: machine manuals answer floor questions (thread "Make machine manuals answer floor questions", 15 Dec 2026)

Server, contracts and tests only. No screen yet: the four screens wait for wireframes Nimish approves.

## Done

- Seed commit: migration `0085_manuals.sql` (tables `document`, `document_chunk`, `document_question`; file kind
  `manual` up to 50 MB in `file.content`), ADR 0165, capabilities `manuals.ask` and `manuals.manage`, RESERVED.md row
  (migrations 0085-0089, ADRs 0165-0169), route-count ratchet 259 to 267.
- Upload `POST /api/v1/manuals` (PDF body, `title`, `make`+`model` or `machineId` in the query). Job
  `document.ingest` reads each page with `unpdf` into passages of at most 3600 characters with their heading; a
  manual with no readable page fails with a message that says it is a scan. A newer ready manual for the same make
  and model replaces the older one.
- Ask `POST /api/v1/machines/:id/manual-questions` stores the question and queues `manual_answer` through
  `ai.suggest` (consent, cap, redactor). Only the top 8 passages found by full-text search are sent. The model must
  quote each point word for word from a passage; `groundManualAnswer` drops any point whose quote is not on that
  page, and `found` is false when no step survives.
- New breakdowns queue `manual_hint` when the machine has a ready manual; `GET /api/v1/tickets/:id/manual-hint`.
- `AI_PROVIDER=bedrock` with `AWS_BEARER_TOKEN_BEDROCK`, `AI_BEDROCK_REGION` (default ap-south-1) and model
  `in.anthropic.claude-sonnet-5`; `AI_PRICE_*` must be set for it.
- Proof: `apps/server/test/manuals.test.ts` (10), `apps/server/test/manuals-rules.test.ts` (11).

## Blocked

Nothing in code. Real use needs: a Bedrock API key in Mumbai with Sonnet 5 enabled, Bedrock India prices for
`AI_PRICE_*`, the plant's `ai.consent` on, and 2-3 real manuals (one scanned) from Nimish.

## Next

- Wireframes: ticket "From the manual" card, Manuals section on the machine page, full-page manual viewer,
  Settings upload. Then a route that serves the PDF page for the viewer.
- Unverified: the Bedrock call against a real account (shape from AWS docs only), Bedrock India prices, answer
  quality on real manuals and real questions.
- The ADR index line for 0165 (docs/adr/README.md) was left out after merging main (loop-guard); add it in the next PR's seed commit.
- Not built: OCR for scanned pages (Textract Mumbai), search for questions written in Gujarati or Hindi script
  (they find no passage yet), a cache for ticket hints.
