# Handoff: PM analytics (PM20) and production's PM requests (PM11)

## Done

- PM analytics, ADR 0315: `GET /api/v1/pm/analysis`, domain `pm-analysis.ts`, screen `screens/v2/pm-analysis/`. No
  migration.

## Next

- PM11 (ADR 0316, migration 0135): Upcoming PM on the Floor with production's requests.
- Planned against actual time once PM types bring `standardMinutes`; machines out of tolerance once PM18 has limits.
- Gujarati: only the tab is translated; the rest falls back to English.
