# ADR 0280: Machine capacity by size, from maker specs per model

- **Status:** accepted (22 Dec 2026, thread "Show machine capacity by size"; Nimish 22 Dec: "build 1 & 2", design
  calls are ours)

## Context

The plant runs about a hundred CNC machines of many models, but nothing in Uptimo knows how big a part each one can
take. So no one can say which sizes of work hang on one or two machines, or whether a stopped machine's work can go
elsewhere. Makers publish the numbers (travels, table size and load, swing, turning length) in spec sheets, mostly
PDFs with a table of several models side by side. The machine list types the model inconsistently ("VX 800",
"VX-800", "VX800").

## Decision

1. **Specs belong to a model, not a machine.** New table `machine_model` (migration 0125): one row per plant per
   model key, with name, make, envelope (`table` or `turning`), other spellings (aliases) and `specs` as JSON
   `{key: {value, by, at, fileName, page}}`. A machine finds its model by `modelKey(machine.model)` (upper case,
   spaces, dashes, dots and slashes removed), then by aliases. No foreign key: the machine list keeps its free text.
   A new table needs this ADR (table budget); a JSON column keeps the 18 spec keys (`SPEC_FIELDS`) out of DDL.
2. **Every value is confirmed by a person.** A value read off a sheet is only a proposal; it is saved only once the
   person ticks it, and it keeps the file and page it came from. A typed value is confirmed by typing it. A missing
   value stays missing and shows as missing; nothing is guessed. Editing: `manuals.manage` (head, admin). Reading:
   `analytics.view`.
3. **Sheets are read on our server, without AI.** `readSheet` (domain `capacity/sheet.ts`) takes the PDF's
   positioned text (`unpdf`), finds the model's column by its name in a header row, and reads each row whose label
   matches a spec rule. Values after a "|" (a second spindle option on some sheets) are ignored. A scanned page or
   a photo has no text: the screen says so and the person types the values. Nothing is sent to a model, so ADR 0007
   (no scans, photos or names to AI) is untouched.
4. **A size** is X travel, Y travel and table load (plus spindle-to-table when given) for table machines; largest
   turning diameter (else swing) and turning length (plus part weight when given) for turning machines. A machine
   **covers** a size when it is the same envelope and at least as big on every known number.
5. **Backups** of a stopped machine (open breakdown) are running machines of the same kind (the plant's machine
   category) that cover its size. A stopped machine whose own specs are missing has "unknown" backups, never "none".
6. **The fleet** is the production machines (CNC segment, not left out of production data, not scrapped): the same
   rule as every other figure, so compressors and generators never show as sizes or stops.
7. **Hours at risk** per size: hours available (plant hours per year × the period), hours lost
   to breakdowns and to PM, from the same counted breakdown log as Today's figures. A size taken by two machines or
   fewer is called thin.
8. **We never say "spare capacity".** Uptimo has no production load, so it cannot know which hours are free. The page
   speaks of machines able to take a size and hours lost, not of spare hours. Spare capacity and transport time
   (Nimish's parts 3 and 4) wait for load data.

## Consequences

- Routes: `GET /capacity`, `GET|PUT|DELETE /machine-models/:key`, `POST /machine-models/:key/read`. Screens:
  `/analytics/capacity` (Machines menu, "Capacity by size") and `/analytics/capacity/models/:key`.
- A sheet laid out unlike a model-per-column table may read little or nothing; the person types the rest.
- Machines whose category is blank are compared with other blank-category machines only.
- Repo is public: sample sheets and plant data stay out of git; tests use made-up models.
