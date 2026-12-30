# Handoff: Send a login on WhatsApp from People (30 Dec)

- Done: "WhatsApp" button in each active People row (`settings-people/whatsapp-button.tsx`, helpers `whatsapp-login.ts`), kit `CrudSpec.rowExtra`. Uses the existing `PATCH /api/v1/logins/:id` with `temporaryPassword`; no server change.
- Password: word + 4 digits from `crypto.getRandomValues`, checked with `passwordProblem`. Built and sent only in the browser.
- Asks first when the person signed in, chose their own password, or the login is off.
- No login: links to the person's page (Give login); the button does not make logins itself.
- Seed: plan/people-whatsapp-seed (scope doc + whatsapp-login.test.ts).
- Unverified: e2e and gallery (CI only).
