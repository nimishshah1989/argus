# Past-clock card wording (29 Dec 2026)

## Done

- `dashboard/tables.ts` `needsOf`: with tickets open and none carrying an SLA (`sla === null` on all), `empty` is
  the new `analytics.needsNow.noClocks` line instead of "Nothing needs you now." Counting unchanged.
- New test `dashboard/no-clocks.test.ts`. Gujarati left blank like other new lines.

## Not done

- A link to Settings > Severity and SLA: the card's text is drawn by `dashboard/InboxCard.tsx`; a .tsx change in a
  screen folder needs `docs/design/v2/scope/dashboard.md` changed (plan-only). The line names the page instead.
- The "0 open" count wording is pinned in dashboard.test.ts (plan-only), so it stays.

## Blocked

- Nothing.
