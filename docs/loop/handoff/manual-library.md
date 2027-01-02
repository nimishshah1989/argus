# Handoff: the manual library, server and reader (1 Jan 2027, thread "Build Ask the manual")

- What: ADR 0166. Migration 0086 (pgvector, `document_page`, model keys, row kinds and codes, vectors, withheld
  rows). Reader service `services/reader` (Docling + RapidOCR, Tesseract second reader and rotation, WebP page
  pictures, BGE-M3 8-bit ONNX). Server: reading jobs (`document.read`, `document.embed`), hybrid search, page check,
  word pairs, withheld rows, 9 new routes, Sarvam for written answers (`AI_MANUALS_PROVIDER`), `ai-credit` alarm.
- Infra: reader container in both composes (1 CPU, 5 GB), image built only when `services/reader` changes (tag = tree
  hash, `reader.tag` shipped with the scripts), demo db image `pgvector/pgvector:pg16` with a one-time reindex when
  the collation changed, demo `t4g.large` and 30 GB disk, reader ECR repos. Every test Postgres is pgvector now.
- Needs a `terraform apply` (prod `infra/terraform`, staging `infra/staging`, demo `infra/demo`) BEFORE the first
  deploy of this PR: the reader ECR repositories must exist or the build step fails. Cosmos also needs
  `AI_MANUALS_PROVIDER=sarvam` and `AI_MANUALS_RESIDENCY_RECORD=ADR 0166` in its secret for written answers.
- Checked here: typecheck, lint, new rule tests (12) and library route tests (6) with Postgres, manuals (10),
  reply contract (376 routes). Reader run locally on both real manuals (kept in /tmp only).
- Not checked here: the reader Docker image build (no Docker in the sandbox; models.py's BGE step was run), the
  packages/db Testcontainers suites with the pgvector image, the deploy workflow.
- Blocked: nothing. Screens wait for wireframe approval.
- Review round (1 Jan, evening): written answers now name the fault asked (`asked`) and the passages about that same
  fault (`matches`); steps from any other passage, or from a second alarm the question does not name, are dropped, and
  a "no match" answer shows "Not in the manuals" (prompt `manual.5`). A 34-question test (made-up questions, 14 the
  manuals do not cover) went from 6 wrong-fault answers to none. "Lockout first" now sits beside the manual's steps.
  Page pictures are one cached blob per page with an address per view; feedback taps (204) no longer fail.

## Follow-up (1 Jan 2027, evening): upload form

- On Cosmos the second upload (Electrical) was saved with the first upload's title and kind, and both kept HMC-4's LH500B. It was corrected through the app's PATCH from Nimish's Chrome before reading finished (models FMH500 only).
- The fix: the form closes as soon as an upload succeeds, and the title follows the chosen file until someone types one.
- Still open: a screen to edit a manual's title, kind and models (the server PATCH exists; the screen edits only word pairs), and a way to remove a wrong upload.

## Follow-up (1 Jan 2027, night): first real questions on Cosmos

- English and Hinglish questions found the right alarms (1090, 1040, 2032) with page pictures. A Gujarati question found nothing: the finished manual had no vectors, because the reader (1 CPU) was busy reading the second manual and every embed call timed out. Fix: the reading child runs at `nice 10`, so `/embed` gets the CPU first.
- Written answers never ran on Cosmos: it has no `ai.consent` and no `ai.monthlyCapUsd`, so the server refuses each question with 409, and the screen still said answers go to Sarvam. Fix: the screen now says written answers are off until consent and the monthly limit are recorded (both are needed in production; Cosmos's limit is now US$10). Recording consent needs Cosmos's signed letter (`pnpm ai:consent`, infra/COMPANIES.md step 6).

## Follow-up (1 Jan 2027, night): reading stuck at a slow page

- On Cosmos the Electrical manual stopped at page 96: pages 97-102 hit the reader's 280 s limit (504) on every try until the job used up its 20 retries. The Troubleshooting vector job gave up the same way.
- Fix: a reader timeout (`slow`) asks for the same pages in halves; a single page still too slow is stored as not read (scan, confidence 0, no text, status check; `isUnreadPage`), and reading goes on one page at a time, growing back to the full batch. Settings shows it as not read and takes its typed text without a picture.
- When the worker starts, `resumeStalled` sends again the newest reading or vector job of a manual whose last job failed for good, so a manual picks up where it stopped after a release. Tests: `apps/server/test/manual-slow-pages.test.ts`, `apps/server/test/manual-resume.test.ts` (plan branch `plan/manual-read-timeout-seed`).
- Cosmos: ai.monthlyCapUsd = 10 (set through the app). ai.consent still waits on Cosmos's signed letter, its signing date and the admin who received it.

## Follow-up (2 Jan 2027): vectors never finished on Cosmos

- Both manuals were read (Electrical 189/189, Troubleshooting 90/90), but Troubleshooting had 0 of 231 rows with a vector and Electrical 0 of 164. Every `document.embed` job failed 20 times with "reader unreachable: TimeoutError" while the reader sat at 100% CPU. So Hindi and Gujarati search stayed off.
- Cause: one call sent 32 passages of up to 512 tokens and waited 8 s + 2 s per passage (72 s). On one reader CPU, 32 passages take longer than that. The worker gave up, and the reader kept working on the abandoned call, holding the embedder lock for the next try.
- Fix: 8 passages per call and 10 s of wait per passage (88 s). No test pins the batch size. After release, re-save a manual's words (PATCH /api/v1/manuals/:id with the same words) or wait for `resumeStalled` to send the failed job again.
- Unverified: the real time per passage on Cosmos (about 3 s is inferred from the 72 s failures, not measured).
- Cosmos consent (ADR 0472, on its own plan PR): on Nimish's written confirmation of 2 Jan 2027, it is recorded with a one-page record in place of the signed letter, which we have not seen (`/mnt/project-files/manuals-release/consent-confirmation-record-cosmos.pdf`). It is run once, from Nimish's Mac (his Mac asks him to allow it), and records the consent at once. Replace the record with the signed letter when it arrives.

## Follow-up (2 Jan 2027): alarm rows split wrongly on Cosmos

- Nimish found the alarm 1090 / 1100 answers odd. Checked against the scans of pages 26 and 27: the odd English ("sane time", "RIGTH POSTION", "MAGAZIN") is printed in the manual itself. Two faults were ours:
  - Alarm 1100's cause ran on into the Chinese half's steps ("1.80TOOL ... X15.0=X15.4=X14.7=1 ..."), because the Chinese "處理方式" label is dropped with the Chinese and "1.80TOOL" was not seen as step 1. Now the label leaves a mark that ends the cause, and "1.80 TOOL" reads as step 1 "(80-tool magazine) ...".
  - Alarm 1090's last 80-tool line sat at the top of alarm 1095's row in the reader's table. `codeRows` now moves numbered lines found before a row's cause back to the row above.
- Test: `apps/server/test/manual-alarm-rows.test.ts` (plan branch `plan/manual-alarm-rows-seed`, made-up rows). After release, re-save each manual's words (PATCH, same words): a words save now cuts the rows again too (before, it only cleared vectors). The slipped-step repair runs over the whole manual, so it also works across a page break.
- Still open (thread "Turn manuals into guided repair help" owns the design): Chinese-only steps, telling conditions from actions, signal codes as code + value, and the exact alarm alone at the top.

## Follow-up (2 Jan 2027): every written answer refused as redaction_failed

- After consent, all 9 written-answer tries on Cosmos settled as `redaction_failed` with nothing sent to Sarvam. Cause (found read-only on the server, terms never printed): Cosmos holds stand-in people names of the form "Person N", so `firstNamesOf` took "Person" as a first name, and our own fixed instructions ("a maintenance person") then read as a leak. It would also have blanked the word "person" in manual passages.
- Fix: stand-in words (person, worker, operator, ...) give no first name. The whole stand-in name is still redacted. Test: `apps/server/test/redact-placeholder-names.test.ts` (plan branch `plan/redaction-placeholder-names-seed`).
- Also worth doing: rename Cosmos's stand-in people records once the real list is loaded.
