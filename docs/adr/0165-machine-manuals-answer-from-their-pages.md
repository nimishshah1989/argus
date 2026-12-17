# 0165 — Machine manuals answer from their own pages, on Claude in India

Date: 15 Dec 2026 · Decided by: Nimish (project thread "Make machine manuals answer floor questions": the design at
https://claude.ai/artifact/Ch7wnuXgukAf2Z6oqtn5TN, and the decision card of 15 Dec 16:34Z, "Bedrock India (Sonnet 5)")

## Context

When a company is onboarded for real, every machine's manual will be uploaded beside the machine (Bhavin, through
Nimish, 15 Dec). Nimish wants those manuals useful on the floor: a technician or ticket handler asks a question and
gets the answer from that machine's manual, and a ticket shows the manual's points for its problem. A manual is
safety text. A confident wrong torque or a skipped lockout step is worse than no answer.

D17 kept two tables for manuals (`document`, `document_chunk`, ticket 60). ADR 0136 already takes text out of a PDF on
our own server with `unpdf`. ADR 0007 chose Claude through Anthropic's API, outside India, and rejected an
India-hosted Claude because its availability was unverified. Since 29 Sep 2026 Amazon Bedrock offers Claude with an
India cross-Region inference profile (`in.` model ids) that keeps prompts and answers in Mumbai and Hyderabad. Argus
already runs in AWS Mumbai.

## Decision

1. **A manual belongs to a make and model**, or to one machine when it is unique. One upload serves every machine of
   that model. A newer upload replaces the older one (`replaced_at`); replaced manuals are not searched.
2. **The PDF stays on our server.** It is kept in its `file` row (kind `manual`, at most 50 MB) until files move to S3.
   The text is taken out page by page with `unpdf` and cut into passages of at most about 600 words, each with its page
   and the heading it falls under (`document_chunk`). Pages without text (scans) are counted and reported; reading
   them (OCR) is a later step under its own record.
3. **Search is Postgres full-text search** (`english` rules, heading ranked above text), only over the ready manuals of
   the machine asked about. No vectors in this step: floor questions are full of codes and part numbers, where words
   match better, and Anthropic has no embedding model, so vectors would add another provider. The evaluation on real
   questions decides whether vectors come later.
4. **Answers come from the passages or not at all.** Two AI features on the existing `ai.suggest` job (D22): consent,
   monthly cap, redaction, retries, cost and log lines are the same as for diagnosis.
   - `manual_answer`, subject `document_question`: a question asked on a machine or a ticket.
   - `manual_hint`, subject `ticket`: up to five points for a breakdown, queued when it is raised if its machine has a
     ready manual.
     The model gets the question and at most eight passages, each under a key. Every step and every safety note it
     returns names its passage key and an exact quote. Code keeps an item only when the key was sent and the quote is
     in that passage; the stored answer carries the manual, page and quote of each item. When nothing survives, the
     answer is "not in the manual" with the three closest pages. Safety notes come first. The model is told never to
     suggest bypassing a guard, interlock or lockout.
5. **The answer is in the asker's language**; quotes, part names, codes and values stay as the manual writes them.
   Search needs English words in this step: a question typed in Gujarati or Hindi script finds passages only through
   a ticket's glossary terms (ADR 0106). A search-words step for those questions comes with the evaluation.
6. **Claude runs in India through Bedrock** (amends ADR 0007, Option A). `AI_PROVIDER=bedrock` sends every AI feature
   to Bedrock's InvokeModel in `AI_BEDROCK_REGION` (default `ap-south-1`) with a Bedrock API key
   (`AWS_BEARER_TOKEN_BEDROCK`) and the model `in.anthropic.claude-sonnet-5` by default. The request body is the
   Anthropic Messages body with `anthropic_version: bedrock-2023-05-31`, and the JSON Schema output format as today.
   `AI_PROVIDER` unset or `anthropic` keeps today's path. One provider serves all features, so with Bedrock the
   diagnosis also stays in India. Bedrock's India prices are not in the price table: `AI_PRICE_*` must be set.
7. **Who:** asking is `manuals.ask` (everyone but the board login). Uploading and replacing is `manuals.manage` (head,
   admin). Both are in the access map.
8. **A question is a row of its own** (`document_question`, dated in the table budget): it exists without a
   conversation, carries the asker's "helped / didn't help", and is scrubbed when a person is erased. It is not a
   `message`: questions asked on a machine page are not posts in a chat, and the chat's retention and delivery rules
   would not fit them.

## Consequences

- No production call for a real plant until ADR 0007's "to verify" lines are filled from Bedrock's terms (region,
  retention, training use, sub-processors). With the India profile the region line reads Mumbai and Hyderabad.
- Text manuals only in this step. A scanned manual says how many pages it could not read.
- Ticket hints cost one call per raised breakdown with a manual; a cache by problem code is a later step if spend shows
  it is worth it.
- The fake provider on staging answers with a sample that cites nothing, so it is grounded away to "not in the
  manual". A real check needs a Bedrock key and the plant's consent.
- Screens (ticket card, machine page section, full-page manual viewer, settings upload) come after wireframes are
  approved.
