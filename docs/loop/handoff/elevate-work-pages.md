# Handoff: elevate Today, Desk and Ticket (thread "Elevate Today, Desk and Ticket pages", 15 Dec 2026)

## Done (PR 984, ADR 0147)

- Today: breakdown-free hero band (`dashboard/HeroBand.tsx`, `elevate-today.css`); the engine figure gains `days`, `record`, `recordDay` (`packages/domain/src/analytics/dashboard-flags.ts`).
- Desk: count tiles with share-of-machines bars, row clock bars (`desk/elevate-desk.css`, `ticket-rows.tsx` `ClockBar`, `TimeCell`). Control order unchanged.
- Ticket: Minutes numbers at title size, stacked time split (`ticket/elevate-ticket.css`, model `TimeSplit`).
- Words: namespace `elevate-work` (Gujarati blank).

## Blocked

Nothing.

## Next

- Unverified: the hero on real staging data, phone width (the band stacks under 760 px), and how the record reads on a plant with short history.
- Floor (phone) and Live board are still on their own layouts (PAGES.md "Not yet").
