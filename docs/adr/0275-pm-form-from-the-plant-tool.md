# ADR 0275: The plant's PM form comes from its PM report tool, onto each machine's plan

- **Status:** accepted (22 Dec 2026; Bhaven's notes PM16; the tool `pm_report_tool.html` arrived the same day)

## Context

ADR 0097 made the checklist able to carry point text, mandatory marks and limits, and seeded only point counts:
nothing else was on file. The plant's PM report tool (form CE-MTN-F-10) is now on file. Its script holds, per machine
type, the numbered points in two sections (Mechanical, Electrical / Electronics) with their full text, and the
readings taken at their points in millimetres. It also lists 123 machines with their type. It holds no limits and
no mandatory marks. It also lists staff names and machine serial numbers, and the repository is public.

The tool's types (Turning Center, VMC, Turn-Mill...) are the plant's words for a form, not `machine.category`, so
writing the form on category plans would need a mapping nobody has confirmed.

## Decision

1. A checklist item gains an optional `section` (up to 60 characters). Older lists still parse.
2. `pnpm pm:checklists <tool.html> --tenant <slug> [--apply]` reads only `REF.types` and the code and type of each
   entry of `REF.machines`, and writes each machine's form on its own active PM plans, where ADR 0097 reads first.
   The staff list and serial numbers are never read. The tool file is never committed.
3. A tick's text is the form's text; a reading's label is "<measurement>: <field>" (for example "Backlash: X"),
   its id `<point>.<field id>` as the tool keys its reports, unit `mm`, section "Measurements".
4. The run reports machines the plant does not have, machines with no plan of their own, and PM plan machines that
   no form covers (the plant has no form for them yet). A second run changes nothing.
5. The PM close shows each point with its words under its section.

## Consequences

- No limits and no mandatory marks: PM18 still waits for the plant's values. The makers' accuracy sheets are not
  PM limits and are not used.
- The tool repeats one text for points 9 and 10 on three types; it is loaded as given and raised with the plant.
- A machine plan's list edited in Settings is replaced on the next run of the command.
