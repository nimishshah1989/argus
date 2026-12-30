**Removed 30 Dec 2026 (ADR 0410).** Nimish: "we don't need like an add from photos machine". The machine photo and
nameplate photo are now optional on the Add machine form; nothing is read from them.

# Add machine from photos (S91)

New screen, nothing in v1 to carry over. Wireframe `design/wireframes/S91-machine-photos.html`; the three steps were
shown to Nimish rendered in the real Uptimo kit, and he answered "Take the right call, go ahead" (30 Dec 2026 02:12Z,
relayed by the coordinator). Rules are in ADR 0380.

| Item                                             | Source                | v2    | Where in v2                                                                      |
| ------------------------------------------------ | --------------------- | ----- | -------------------------------------------------------------------------------- |
| Machine photo, shown wide, kept in Uptimo only   | Nimish 29 Dec, note 6 | new   | Step 1, saved to the machine's files                                             |
| Plate photo                                      | Nimish 29 Dec         | new   | Step 1; read by AI in India, one line says so (ADR 0382, 0383)                   |
| New machine's kind, code and type                | ADR 0380              | new   | Kind picker, then step 1                                                         |
| Plate kept in view, tap to enlarge               | coordinator, note 2   | new   | Step 2, sticky at the top                                                        |
| All values in one card, label small, value large | coordinator, note 3   | new   | Step 2 and step 3                                                                |
| Tap a value to correct it                        | coordinator, note 1   | new   | Every value is a field; typing ticks it                                          |
| Only clear readings ticked, doubt shown          | coordinator, note 5   | new   | Unticked rows say why (worn, not a number in the unit)                           |
| Values found online, apart from the plate's      | Nimish 29 Dec         | new   | Step 3, each with its page inside its row; kept only when that page backs it     |
| Dealer listing marked weaker                     | coordinator, note 4   | new   | "Dealer listing, less sure"                                                      |
| Many machines in a row                           | coordinator           | new   | "Add next machine" keeps the kind                                                |
| From the machine's own page                      | coordinator           | later | Address `?photos=<machine id>` works; a button on the machine page comes next PR |
| Company can switch AI reading off                | coordinator, 30 Dec   | new   | Settings > Company, switch "Read plate photos with AI" (on unless turned off)    |
