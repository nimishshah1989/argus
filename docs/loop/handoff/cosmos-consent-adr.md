# Handoff: ADR 0472, Cosmos manual consent from Nimish's confirmation (2 Jan 2027)

- Records the decision only. The consent is written on the Cosmos server (infra/COMPANIES.md step 3 pattern), run from Nimish's Mac once he allows it: `tools/ai-consent.ts cosmos --letter <the record PDF> --signed-on 2027-01-02 --by <Cosmos admin login> --features manual_answer,manual_hint --wording nimish-confirm-2027-01-02 --allow-remote --production-confirm`.
- The record used as the letter: `/mnt/project-files/manuals-release/consent-confirmation-record-cosmos.pdf` (project files, not the repo).
- Next: when Cosmos's signed letter arrives, record it with the same command, so it replaces this record.
