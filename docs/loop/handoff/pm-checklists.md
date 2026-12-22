# Handoff: the plant's PM form on each machine (ADR 0275, Bhaven PM16)

## Done

- `pnpm pm:checklists <pm_report_tool.html> --tenant <slug> [--apply]` writes each machine's form (point text,
  sections, readings in mm) on its own PM plan. Dry run reports unknown machines, machines with no plan, and PM plan
  machines with no form. Reads no staff names or serials; the tool file is never committed.
- Checklist items take an optional `section`; the PM close shows each point's words under its section.

## Next

- Run on Cosmos via the Mac (dry run, snapshot, apply). The real file parsed locally: 9 forms, 123 machines.
- PM report in the app (sign-offs, section comments, PDF like CE-MTN-F-10) and the ticket number at the filed report.

## Also in this PR

- `pnpm pm:cancel-old-jobs --tenant <slug> --admin <username> --refs <refs> [--apply]` cancels the old nightly job's
  PM tickets through the Desk's own Cancel (history kept, reason and audit line); leaves started or non-PM tickets.
  Nimish chose "Cancel all 22" on 22 Dec (WR-51457..WR-51479, not 51464), after PR 1127 is live, snapshot first.

## Demo and trials (added 22 Dec, Nimish: "these features properly on demo version")

- `pnpm pm:forms <pm_report_tool.html>` writes `apps/server/src/seed/pm-forms.json`: the nine forms only (point texts, sections, readings). No machine, person or serial number.
- The demo's turning, vertical and horizontal machining centres and grinders now carry their type's form (TC, VC, HMC, GRD); their six months of done visits are closed against it (every tick, every reading, sample values a few thousandths of a mm). Lathes, washers, compressors and generators have no plant form and keep twelve numbered points.
- Trials are copies of the demo, so they get the same.
