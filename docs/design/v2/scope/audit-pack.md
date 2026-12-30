# Audit pack: coverage (ADR 0145)

New screen, no v1 page. Route `/settings/audit-pack`, for admin and head (capability `audit.read`). Wireframe v2 approved by Nimish in the project thread on 15 Dec 2026, 02:24Z.

| Item                                                               | Source       | v2            | Where in v2                                                     |
| ------------------------------------------------------------------ | ------------ | ------------- | --------------------------------------------------------------- |
| Pick a period (last month, last quarter, last 12 months, own days) | wireframe v2 | new           | Period select, two date fields for own days                     |
| Readiness and what is missing                                      | ADR 0145     | new           | Top card: readiness pill, one pill per gap, next best step      |
| One click to the PDF                                               | brief        | new           | "Make audit pack (PDF)" button, `GET /reports/audit-pack.pdf`   |
| Five headline figures against the days before                      | wireframe v2 | new           | Key cards (PM compliance, breakdowns, MTTR, MTBF, availability) |
| What goes in the pack, per register                                | ADR 0145     | new           | Registers table: ready, rows, gaps                              |
| Form number, revision, approver per register                       | ADR 0145     | new           | Form headers card, saved to setting `audit.forms`               |
| Spares, targets, XLSX copy                                         | ADR 0145     | not built yet | Named on the screen under "Not in this version"                 |

- 29 Dec (settings button check): each register's Open goes to the page that holds its records (Machines settings, PM
  dates, Breakdowns, Reports, Asset register, Spares, Audit trail); it did nothing. A machine never given a criticality
  counts as B, as Settings > Machines shows it, so the pack no longer says "34 have no criticality". Nothing was removed.

## Design sweep, 29 Dec 2026

Polish only (Nimish, 29 Dec 23:27 IST: "fix this cosmetic stuff", nothing moves): headings, card widths, alignment, spacing and date wording. Nothing on this screen was moved, renamed, added or removed.

Round 5 of the design sweep (29 Dec 2026): the headline Breakdowns card counts production machines; the register gap says "on any machine", so 187 and 224 read as different counts, not a mistake.
