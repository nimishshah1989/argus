# 0490 — A machining engine reads CNC programs and checks them before a setter runs them

Date: 1 Jan 2027 · Thread "Plan machining simulation inside Uptimo". Nimish (1 Jan 13:47Z) sent a test-part drawing (TP-01), a 3D simulation of its program O2001 (CVM-1370, Mitsubishi M80) and a sample job card, and asked (13:52Z) to develop "drawing in, job card out" as a capability, built in parallel with other work. Plan: https://claude.ai/artifact/9KskWGevf8grqyUPyonrHz.

## Decision

1. **One engine for the simulator and the checks.** `@uptimo/domain/machining` reads G-code (FANUC 0i and Mitsubishi M80 dialect for the codes listed in the engine) into timed tool-centre moves: rapids, feeds, G02/G03 by I/J or R, G41/G42 cutter compensation, G43/G49, G28, G73/G76/G81-G86/G89 cycles with G98/G99, G90/G91, G20/G21, G94/G95, dwell, tool change, stops. The screen will draw these moves; the checks read the same moves, so what is shown and what is checked cannot disagree.
2. **Checks block, not decorate.** Errors: rapid into material (height map of the raw block), tool body into a keep-out box (clamps), axis travel, spindle above machine or tool limit, cutting with spindle stopped or without G43, unknown tool, missing D radius, inside corner too tight for the cutter (gouge), bad arcs, tap feed that reads like a pitch under G94. A job card may not be marked ready while any error stands.
3. **AI never writes G-code.** Later steps let AI read a drawing into features a person confirms; programs come from fixed recipes per feature and a controller post, and pass this engine before anyone can download them.
4. **Tap feed is a machine setting** (`tapFeed: 'per-minute' | 'pitch'`), because whether a controller takes the pitch in F during a synchronous tap under G94 must be read from its manual, not guessed.
5. **Pure domain code.** No I/O, no clock, no AI call; nothing about a drawing leaves the company through this engine.

## Why

A wrong number in a program can crash a spindle or hurt a setter. A deterministic engine can be tested line by line against known programs; a model's output cannot. The simulation Nimish sent draws moves but does not check material, travel or holders.

## Consequences

- Test programs: TP-01 O2001 (a made-up sample part, "for software test only") and a made-up drill-and-groove plate. Customer programs and drawings never go in the repo.
- First real finding: O2001's `G84 ... F1.5` at S300 under G94 is 1.5 mm/min unless the M80 reads F as pitch there (verify in the M80 programming manual before the prove-out).
- Not modelled yet: drill point and chamfer tapers in the stock, tool holders, 4th axis, G18/G19, macros and subprograms, finished shape against the drawing. Each is a later step in the plan.
