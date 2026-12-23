# Handoff: PM analytics (PM20) and production's PM requests (PM11)

## Done

- PM analytics, ADR 0315 (PR 1173): `GET /api/v1/pm/analysis`, domain `pm-analysis.ts`, screen
  `screens/v2/pm-analysis/`. No migration.
- Production's requests on a PM, ADR 0316: migration 0135 (`pm_occurrence.requests`), rules in domain
  `pm-requests.ts`, server `pm/requests.ts` and `pm/request-routes.ts` (4 routes), Floor `UpcomingPm.tsx`, one card
  `ticket/parts/PmRequests.tsx` for the job, its checklist and the PM date page, and a block on the PM report PDF.
- Taking the machine back from the Floor (ADR 0316 addendum): `floor/TakeBack.tsx`, `handover` on the PM item.

## Next

- Planned against actual time once PM types bring `standardMinutes`; machines out of tolerance once PM18 has limits.
- Gujarati for PM analytics: only the tab is translated; the rest falls back to English. PM requests are translated.
- Ideas not built: tell maintenance when a request is written; carry an unanswered one to the next PM.
