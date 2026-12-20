# 0203 — The General shift does not rotate

Date: 20 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review" (Team rows taken over from the review thread).
Bhaven's review notes (19 Dec), row 67. Nimish asked for the whole review to be built (20 Dec 13:45Z) and said yes to
plan/ seed branches and merging each batch once green (13:57Z).

## Decision

1. **A shift can be marked as outside the rotation.** The planner's shifts (`roster_shifts` setting) take an optional
   `rotates` flag; missing means true, so every shift saved before stays as it was.
2. **The General shift is that shift.** Team > Planner > Settings offers "Add the General shift" (code `G`, 09:00 to
   17:30, not rotating), and a plant with no shifts saved starts with it beside the three shifts. Its hours are a
   starting guess: the head edits them on the same form. Any shift can be switched out of the rotation with
   "Rotates with the others".
3. **Rotation turns only the rotating shifts.** "Rotate the board" moves people along the rotating shifts only; people
   in the General shift stay (counted with the fixed-shift people in the preview) and nobody is moved into it. The
   handover and the night-shift count read the rotating shifts only.

## Not built here

Row 68 (shift planning) is on hold until Bhaven sends how shifts are planned. Nothing else in the planner changes.
