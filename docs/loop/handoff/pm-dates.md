# Handoff: PM dates screen (PR 976)

- Built: `apps/web/src/screens/v2/pm-dates/` on the PR 954 server (ADR 0095). Route `/analytics/pm-dates`, menu tab "PM dates" (capability `pm.view`).
- Rules in `model.ts` (lists, who may press what, Needs you, next-best days); the server re-checks every move.
- Not built: phone floor confirm flow (locked phone flows need Nimish), plant holidays in next-best days.
- Unverified: never run against staging data in a browser from this sandbox; CI e2e only.
