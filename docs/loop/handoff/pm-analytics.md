# Handoff: PM analytics (PM20), PM requests (PM11) and the PM day (PM32)

## Done

- PM analytics, ADR 0315 (PR 1173): `GET /api/v1/pm/analysis`, domain `pm-analysis.ts`, screen
  `screens/v2/pm-analysis/`. No migration.
- Production's requests on a PM, ADR 0316: migration 0135 (`pm_occurrence.requests`), rules in domain
  `pm-requests.ts`, server `pm/requests.ts` and `pm/request-routes.ts` (4 routes), Floor `UpcomingPm.tsx`, one card
  `ticket/parts/PmRequests.tsx` for the job, its checklist and the PM date page, and a block on the PM report PDF.
- Taking the machine back from the Floor (ADR 0316 addendum): `floor/TakeBack.tsx`, `handover` on the PM item.
- One day of PMs against people's hours, ADR 0317: `GET /api/v1/pm/day`, domain `pm-day.ts`, server `pm/day.ts`, screen
  `screens/v2/pm-day/`, opened from a day of the PM calendar (`onOpenDay` on the kit's month calendar).

## Next

- PM day: once `standardMinutes` exists, let the server put a person on two PMs a day when both fit.

- Planned against actual time once PM types bring `standardMinutes`; machines out of tolerance once PM18 has limits.
- Gujarati for PM analytics: only the tab is translated; the rest falls back to English. PM requests are translated.
- Ideas not built: tell maintenance when a request is written; carry an unanswered one to the next PM.
