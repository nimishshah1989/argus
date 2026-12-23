# 0310 — Mouse-sized controls on a desk, finger-sized on touch

Date: 23 Dec 2026 · Thread "Set one design rhythm for every page". Decided by Nimish on a decision card (23 Dec
01:17Z, option "Mouse-sized on desktop").

## Context

- LANGUAGE.md set every target at 44 px. On a desk with a mouse that made every button a finger-sized block: a
  card's "Show the rows" was 44 px tall beside a 14 px title, and the page tab rows 38 px, so desk pages read as
  oversized (Nimish, 23 Dec: "oversized stuff which is just looking ridiculous").
- The plant uses phones and tablets on the floor (touch) and desk PCs with a mouse in the office.

## Decision

1. With a fine pointer on a screen 1025 px or wider (`@media (pointer: fine) and (min-width: 1025px)`), a kit
   button (`.v2-btn`) is 36 px tall, 32 px inside a card or table card, and a segmented tab 32 px.
2. A touch screen of any size, and any screen narrower than 1025 px, keeps 44 px.
3. Controls that set their own larger size (floor buttons, the speak button, sign-in, Fix Finder, targets) keep it:
   they are left out of the rule by name (`:not(...)`). The rule carries `.v2-app` weight because `v2.css` loads after
   the other kit sheets and an equal-weight rule would lose to it.
4. Lives in `apps/web/src/ui/v2/rhythm.css`.

## Consequences

- Desk pages are tighter; WCAG 2.2 AA's 24 px minimum target is still met with room.
- A touch-screen PC that reports a mouse as its main pointer gets the smaller buttons.
- `e2e/settings-jobs.spec.ts` checks the retry button at 32 px on the desk project; its phone check stays at 44 px.
