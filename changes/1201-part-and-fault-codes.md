- Part and fault codes, first piece: a close report now stores where on the machine, which part, what went wrong and
  what was done, read from its own words, but only the codes the app is sure of, marked as read by the app.
  `pnpm codes:read` fills old reports (dry run by default; a person's codes are never touched; the app never guesses
  a cause). Nothing on screen changes yet (ADR 0330).
