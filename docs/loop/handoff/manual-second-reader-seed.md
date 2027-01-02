# Plan seed: the second reader's codes (2 Jan 2027)

Measured on Cosmos's Troubleshooting manual (34 pages with unsure codes, rendered as the reader does, counts only):
Tesseract `--psm 3` found 0 of 58 unsure 4-digit alarm numbers (`--psm 6`: 52, `--psm 11`: 57). 9 of 10 unsure signals
were there but fused: "≠1" read as "41" or "#1" ("X14.741", "X4.6# 1"), or letters glued in front ("GHIX1.0=1").

Test `apps/server/test/manual-second-reader.test.ts` (made-up text): a fused "41"/"#1"/"=1" or glued letters still count as
seen; a different signal does not. Build: `seenAnywhere` in codes.ts; reader second pass `--psm 11` (reading.py).

## Build

- codes.ts `seenAnywhere`: a signal also counts as seen with "41"/"#1"/"=1" fused after it or letters glued before it;
  its digits must still stand apart from other digits.
- reading.py: second pass `--psm 11`.
- Checks: 64 manual tests pass, typecheck 0, lint clean, reading.py compiles.
- Takes effect only for pages read after release: unsure codes are stored at reading time and the Tesseract text is
  not kept. The two Cosmos manuals need reading again (there is no "read again" action yet; re-upload would lose plant
  words and checks). Follow-up: a read-again action that keeps words and checks.
