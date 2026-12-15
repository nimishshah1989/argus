# Handoff: one action vocabulary and machine kinds (ADR 0150)

Done: seed `plan/action-tiers-seed` holds the kit (button tiers, `PageActions`, machine kinds in `segment.ts`, kind icons and tokens, calendar heat corner, the three pinned tests). This branch moves every page-wide "rows behind" and download into `PageActions` on 16 v2 screens (list in the PR body), prints the Monthly calendar as bold hours with the day in the corner, and passes `category` into figure chips.

Next: section-level drills (shift-kpis, mttr AllNumbers, machines-register "See the N machines") are already secondary-tier but stay at their section's title on purpose. Charts that colour series by segment pick up the new segment colours; no chart colours by kind yet (follow-up if Nimish wants kind series). Chips built from a code alone use code letters; a machine-code to category map from the server would make every chip exact.
