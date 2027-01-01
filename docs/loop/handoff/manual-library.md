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
