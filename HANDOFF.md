# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Write the Uptimo brochures" · **Branch:** claude/project-thread-hav9zh

## This PR: the demo values a lost machine hour at ₹1,000

- Bhaven, 30 Dec 12:34 IST: the invented demo company's "Throughput per machine hour" is ₹1,000, not ₹1,800, so the
  money screens, brochure, guide and website show one set of figures (617 h × ₹1,000 = ₹6.17 lakh).
- `DEMO_PROFILE` (seed/demo-data.ts) = product defaults with `mmThroughput: 1000`, written as the demo's
  `analytics.profile` setting by `createDemo`. Prospect trials and real companies keep the product default (₹1,800).
- Seed: plan/demo-hour-value-seed (new test apps/server/test/demo-hour-value.test.ts).

## Next

- After merge + deploy, the nightly demo reset writes the new profile. Until then the live demo still shows ₹1,800;
  an admin can set it now in Settings, Analytics profile, "Throughput per machine hour".
