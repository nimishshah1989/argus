# 0209 — Add machine from the register, with every field of the old machine form

Date: 20 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes (19 Dec), row 36.
Nimish asked for the whole review to be built (20 Dec) and said yes to plan/ seed branches and merging each green batch.

## Context

Row 36: a prominent Add machine button at the top right of the Machines register, opening a form like the old
platform's that covers every field of the register (the columns of row 34) and every category. The machines
resource (`POST /api/v1/machines`, the Plant settings sheet) took only code, segment, category, cell, area, location,
make, model, serial, year, status and criticality. The register prints more: controller, controller model and serial,
date of purchase, power, capacity, asset code (columns of `machine` since migration 0001) and length, width, conveyor,
efficiency (kept in `machine.metadata`).

## Decision

- The machine contract gains the nameplate columns (`controller`, `controllerModel`, `controllerSerial`, `purchasedOn`,
  `powerKw`, `capacityKva`, `assetCode`) on create, edit and reply (optional in the reply schema). Edits of them are
  audited like any machine field.
- Create also takes `lengthMm`, `widthMm`, `conveyor`, `efficiency`, stored in `metadata` under the names the export and
  the machine page already read (`length`, `width`, `conveyor`, `efficiency`). An edit never rewrites `metadata`, which
  also holds the production switch (ADR of ticket 77); editing those four waits for the machine page batch.
- The register shows Add machine (primary) beside the document head for the plant head and the admin (capability
  `settings.lists`, the same as the settings sheet). The form opens as a full page (ADR 0170). The Plant settings
  sheet does not show the new fields; it declares them hidden with a reason.
- The register's figures are worked out again a few seconds after a change, so the page reads again at once, then at
  3 and 8 seconds.

## Consequences

- No migration: every column already exists. No new route.
- Checked on a local demo build: a machine added with the form is stored with its nameplate and metadata, and shows in
  the register and its counts within seconds.
