# Handoff: the drawer floats over the page below 1440 px

- Why: Nimish, 14 Dec, on staging /analytics/machines?drawer=figure:registers at about 1280 px: "page is half". The drawer took its own 420 px column, leaving the page about 800 px.
- Seed plan/drawer-overlay-seed (ff3a91429f5fd1a44ef22d1b8159a5393e53ecad): apps/web/src/ui/v2/shell.css (761-1439 px: open drawer fixed at the right, solid panel, page and named rail keep their width) and ADR 0081. The Desk and the board are left out (ticket beside the list, ADR 0056; desk-two-pane.spec).
- Checked in the gallery (v2-machines-register with the registers drawer): page width 940 px at 1000, 1068 px at 1280 (was about 800), 960 px at 1440 (reflow kept).
- Gallery e2e: 260 passed; 4 board/settings page-load timeouts under 4 workers passed when rerun alone (6 of 6).
- Not checked: the live staging page in a browser (the sandbox cannot reach staging).
