# Handoff: Approvals follow-up

- Done: spares stock-file load gated under "Upload that replaces existing rows" (only when a known spare's stock changes); access switch refused (409) and shown locked while the plant has fewer than two admins.
- Checked locally: stock file held, second admin approved, stock written as the maker; one-admin refusal; two admins can turn it on.
- Not done, on purpose: the HR people file is an operator command-line loader, not an in-app upload, so nothing to gate. Supervisor default without Analytics for new plants is left out: the built-in default also applies to Cosmos, whose Supervisor level is not saved, so it would change Cosmos on release.
- Unverified: server suite (Docker) in CI only.
