# Plan seed: the second reader's codes (2 Jan 2027)

Measured on Cosmos's Troubleshooting manual (34 pages with unsure codes, rendered as the reader does, counts only):
Tesseract `--psm 3` found 0 of 58 unsure 4-digit alarm numbers (`--psm 6`: 52, `--psm 11`: 57). 9 of 10 unsure signals
were there but fused: "≠1" read as "41" or "#1" ("X14.741", "X4.6# 1"), or letters glued in front ("GHIX1.0=1").

Test `apps/server/test/manual-second-reader.test.ts` (made-up text): a fused "41"/"#1"/"=1" or glued letters still count as
seen; a different signal does not. Build: `seenAnywhere` in codes.ts; reader second pass `--psm 11` (reading.py).
