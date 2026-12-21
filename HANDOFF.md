# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Fix tables, menu and desktop layouts" · **Branch:** claude/project-thread-0c19og

## This PR: Desk full width on desktop (issue 1045, part 3 of 5; ADR 0231)

- Seed `plan/desk-wide-seed`: ADR 0231; `e2e/desk-queue.ts` (`openQueue` taps a segment button only below 1024 px, `listsOneAtATime`); the Desk e2e specs that tapped Work/Tasks use it; gallery desk-order reads the queues side by side on a wide page.
- Build: desk `View.tsx` draws all three queues (`.v2-desk-queues` > `.v2-desk-queue[data-chosen]`), segments wrapped in `.v2-desk-segments`; `MineView.tsx` wraps its lists the same way (Closed list split out); `phone-app.css` hides unchosen queues below 1024 px and lays them in a grid above it, tab bar as one top row.
- Same markup at every width; only CSS changes the layout.
- Merged before: tables PR 1046 (ef63e59), top menu PR 1047 (f3e98b9).

## Next

4. Chat two-pane full height on desktop. 5. Floor top tabs + report form beside My complaints. Phone views unchanged. Mockups: /mnt/project-files/layout-proposal/.
