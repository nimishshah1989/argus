Operations: `pnpm cleanup:test-rows --tenant <slug> --operator <name> [--stuck-after-hours 6] [--apply]` switches off coded placeholder people that nothing points at, and marks an import batch failed when it has been running for over 6 hours, made no ticket and no import is in flight. Rows still in use are listed and left alone. Dry run by default, deletes nothing, every change audited.

Fix: a breakdown ticket's "machine average downtime" counted reports by the UTC day, so between midnight and 05:30 plant time it missed that night's breakdowns. It now uses the plant's day.
