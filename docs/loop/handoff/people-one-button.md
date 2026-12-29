# Handoff: People one button per row (29 Dec)

- Done: `CrudSpec.open.only` (no Edit in the row); person page `PersonDetails` (Edit details = People form via kit `Form`, Switch off with reason; closes the page after switching off); Access "(part)" under the word; intro reworded.
- Checked locally (111 people, after the Settings menu from main): table 1118 px in a 1118 px card at 1440; edit cell and switch off from the person page work; switched-off row shows Switch on.
- Seed: plan/people-one-button-seed (e2e add/edit and switch-off through the person page, unit `open.only`).
- Unverified: e2e suite only in CI.
- Name opens the person page too (crud-page FirstCell href from `spec.open`), so a person with no login is edited/switched off from the same page Give login opens.
