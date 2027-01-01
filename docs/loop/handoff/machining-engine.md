# Handoff: machining engine (ADR 0490)

- Thread "Plan machining simulation inside Uptimo". Step 2 of the plan https://claude.ai/artifact/9KskWGevf8grqyUPyonrHz: pure engine `@uptimo/domain/machining` (parse, interpret, cutter comp, cycles, height-map stock, checks, times). No screen, no server route, no table yet.
- Tests: packages/domain/test/machining-engine.test.ts (22) on TP-01 O2001 and a made-up plate. Seed: plan/machining-engine-seed.
- Open: whether the M80 reads tap F as pitch under G94 (O2001 line 225); simulator screen (step 3) waits on Nimish's choice "any program first" vs PDF-to-program and a wireframe approval.
