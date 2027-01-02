# Manual answers keep group labels and signal values (2 Jan 2027)

Seen on Cosmos after PR 1370: the written answer for alarm 1090 gave 5 of 7 checks. It dropped the "40 tools" /
"80 tools" labels and merged checks that read the same in both groups. For alarm 1100 it dropped the X-signal codes.

- features.ts task (prompt manual.6): give every group's steps, each starting with its group; the same check in two
  groups is two steps; keep signal codes and values exactly, with = or ≠.
- Not testable offline (model behaviour). After release: ask "alarm 1090" and "alarm 1100" on Cosmos and count the steps.
- Checks: 58 manual tests pass, lint clean.

## Review fix (signal values)

- `signalValuesIn` + grounding: a step's signal expressions (X21.0=X21.4=1, X22.6≠1) must appear in its cited passage;
  a flipped sign or value drops the step. Seed plan/manual-signal-values-seed (test manual-signal-values.test.ts).
- Checks: 60 manual tests pass, typecheck 0, lint clean.
