# 0491 — Check any CNC program from the machine page, in the browser

Date: 2 Jan 2027 · Thread "Plan machining simulation inside Uptimo". Nimish (1 Jan 13:52Z) asked to build "drawing in, job card out" as a capability; the coordinator chose "any program first" (job card flow for a program the plant already has, before programs are written from drawings). Nimish (2 Jan 02:07Z): "finish everything and get it live on cosmos".

## Decision

1. **A "Check a CNC program" page per machine** (`/analytics/machines/:id/program`, screen S98), reached from a button on the machine page's nameplate card, shown only on milling machines (VMC, HMC, machining centres, milling machines). Lathes and turning centres are left out: their G-code (diameter X, turning cycles) is not read by the engine yet. No new menu item: the check belongs to a machine, and Nimish does not want the menus to grow.
2. **The program never leaves the computer.** The page reads the pasted or opened file and runs the machining engine (ADR 0490) in the browser. Nothing is sent to the server and nothing is saved. Plant programs and customer parts stay with the plant; the page says so.
3. **The machine's facts come from its model specs** (ADR 0280): X and Y travel and the top spindle speed, only values a person confirmed. A spec nobody entered is shown as not known and is not checked. Rapid rate and tool change time are not in the specs yet: the page starts them at 24 m/min and 6 s and says they are starting values.
4. **Tools are read from the program and confirmed by the person.** The page lists every tool the program changes to, with the program's own heading; a diameter is filled in only when the heading names it right after a tool word ("DRILL 8.5", "TAP M10X1.5", "DIA 50"), and is marked as read from the note. A tool without a diameter is not checked, and the page says so as a warning, not an error: a gap in what the person typed is not a fault in the program (the same for a D register whose tool has no diameter). D n is taken as the radius of T n (the common shop habit), stated on the page.
5. **Travel is checked as width.** The work offset is not known on this page, so a program is an error only when it moves further in X or Y than the whole travel. Z is not checked here (G28 and tool length make the program's Z span meaningless without the machine's offsets).
6. **What the page shows:** run time, errors, warnings and notices (worst first, each with its program line), the path from above (rapids apart from cuts, with the raw block when given), time per tool, and the program's stops (M00, M01, M30) with their notes, which are the setter's inspection points.
7. **Not checked yet, and said on the page:** clamps (keep-out boxes are in the engine but not on this page), tool holders, the finished shape against a drawing.

## Why

The plant already has proven programs; checking one before a setter runs it is useful now, and needs no drawing reading, no AI and no data leaving the company. It is also the engine's first real test on plant programs, before programs are generated.

## Consequences

- Who sees it: anyone who may open the machine page. Reading the model specs needs the analytics view; without it the facts are not known and the program is still checked for everything else.
- Later steps (plan doc): keep-out boxes for clamps, a job card that stores a checked program with setup steps and inspection stops, then programs written from confirmed drawing features.
