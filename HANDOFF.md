# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Add machines from photos" · **Branch:** claude/project-thread-ua58jp

## This PR: add machines from photos (S91, ADR 0380)

- Server: the AI provider takes pictures (`images`) and Anthropic web search (`webSearch`, `web_search_20260318`,
  sources = the search's result URLs); search price counted in the monthly cap (limits.ts, gates.ts split out of
  suggest.ts). Features `machine_plate` (plate photo, Bedrock Mumbai, consent-gated) and `model_lookup` (route
  `lookup`: ANTHROPIC_API_KEY only, make + model words only, one subject per model key). Routes in
  ai/machine-photos/routes.ts: GET /machine-photos/reading, POST+GET /machines/:id/plate-reading, POST+GET
  /machines/:id/model-lookup. Model specs keep `{url, kind}` for a value found online.
- Web: screens/v2/machine-photos (steps: kind, photos, plate values in one card with the plate sticky, online values
  with their page, done), opened at /settings/machines?photos=new from Add machine's "Add from photos". Photos shrunk
  to 2,000 px JPEG on the phone. Gallery: /gallery?view=v2-machine-photos&step=1|2|3 (made-up plate).
- Seed: plan/machine-photos-seed (ADR 0380, S91 wireframe + approval, route-count 367, new tests). "Add from photos"
  hidden until plate reading is on; plate photos only on Bedrock ap-south-1.
- Also on main: Daytime shared-parts round 13 (PR 1305): when a word column follows, a short first column is as wide as its values (rhythm.css 38). Data checklist Order column: 734 → 97 px. 1299 is live on all three sites, and 1302 is merged and waiting for the release. Polish only. Gallery analytics-breakdown-pages.spec.ts sometimes misses its 5 s chart wait on main, and it did so before these rounds too.

## Next

- Off until switched on: plate reading needs AWS_BEARER_TOKEN_BEDROCK + AI_PROVIDER=bedrock on the server and each
  company's signed AI consent; the lookup needs ANTHROPIC_API_KEY. Not loaded on Cosmos.
- Accuracy: ~30 real plate photos from Bhaven, score right/blank/wrong per field (target wrong < 2%).
- Next PR: "Add photos" button on the machine page (address already works: ?photos=<machine id>).
- Unverified: no real Bedrock or Anthropic call was made from here; server route tests run in CI (Docker).
