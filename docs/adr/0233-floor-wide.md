# ADR 0233: The floor on a desktop

- **Status:** accepted (Nimish, 21 Dec 2026, layout plan approved on the decision card; mockup after-floor-desktop.png)

## Context

Nimish (21 Dec): on a desktop the floor opens as a small phone box with the tabs at the bottom of the screen.

## Decision

1. From 1024 px the floor tabs (Report, My complaints, PM jobs, Chat) are one row at the top of the screen, with the
   account button at its right end; the page is up to 1280 px wide.
2. The Report page shows the person's complaints beside the report form, so a new complaint appears next to the form
   once it is sent. The My complaints tab still opens the list on its own.
3. The complaints beside the form leave out their own sync line: the page shows one status.
4. A phone is unchanged: one column, the tabs at the bottom.

## Consequences

- The floor e2e check for "In progress" after sending reads the report form's status, since the same word now also
  appears in the list beside it on a desktop. Changed on the plan seed.
