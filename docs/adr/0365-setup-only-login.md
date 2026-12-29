# 0365 — The "Setup only" login

Date: 29 Dec 2026 · Thread "Set up a company from one Excel". S90 (approved by Nimish 29 Dec 15:17Z) gives the person who sets a new company up a login that opens on the setup sheet and the progress page and nothing else, and that is switched off on go-live day. The coordinator added (16:49Z): it must not be able to make logins or change anyone's access.

## Decision

1. **A new capability, `setup.fill`** (Settings, edit), held by the admin by default. It opens every setup route: the progress page, the whole-company workbook, the setup sheet, each list's template and upload, reading a list from a document, and the "Your company" totals (`setup.targets`, which `settings.lists` can also write). Before this, those routes asked for `people.manage`. The admin holds both, so nothing changes for the admin. The rule is `canSetupFill`: `setup.fill` or `people.manage`, never on a shared login, so each load names one person.
2. **Logins stay with `people.manage`.** The Logins list makes logins and hands out first passwords. Its template, upload and apply refuse a login without `people.manage`, and the workbook and setup sheet leave it out altogether (ADR 0364).
3. **The "Setup only" role is a plant-made role** (ADR 0130), not an eighth built-in one. No migration is needed. It is based on the operator role (the one that holds least) and holds exactly `SETUP_ONLY_CAPABILITIES`: `setup.fill` and `emergency.raise` (every login may raise an emergency). The admin makes it with one button on the progress page ("Let someone else fill it"), which puts a chosen personal login on it. The role is created the first time and found by its name after that. It can also be given on the Access page.
4. **Where it lands.** A login whose grants are `setup.fill` and nothing beyond that role (`isSetupOnly`) signs in to `/settings/setup?sheet=segments`. Its Settings menu lists Company setup alone, and the progress page hides the links to the company page and the access map. The server still decides every request.
5. **Approvals.** `setup.fill` counts as a Settings right (`GATED_SETTINGS_CAPABILITIES`), so where the plant has approvals on, giving it waits for a second person, like every other Settings right.
6. **Go-live day.** The admin switches the login off on People and access, as with any login. No timer is built.

## Consequences

- Filling setup can be handed to an office person without making them an admin.
- A plant that changed the admin role keeps `setup.fill` until it takes it away. The People page shows it under "Lists".
