# Handoff: Why-Why says "none past the limit" instead of "not computed"; demo gets long stops

## Done

- Why-Why page: when the engine computed the figure and found no breakdown past the limit, the page now says so with
  the limit in hours, over an empty table. "Not computed yet" stays only for a figure the engine did not compute.
- Demo history: about 1 breakdown in 33 now runs 12 to 48 hours (Cosmos has about 3% over 12 hours a year), so the
  demo's Why-Why page has rows. Same dice draws, so the ticket count (534) and every other draw are unchanged.
- Checked: Cosmos already shows 47 rows this year (read-only, 23 Dec); a local demo rebuild shows 9 rows this year.

## Next

- Other engine pages also say "Not computed yet" when a figure is merely empty for the period; worth the same split.
- Gujarati for the two new lines falls back to English (Gujarati is off product-wide).
