# HANDOFF

## Where this session stopped (29 Dec 2026, thread "Put the new logo in the app")

- The old blue "U" app icon is replaced by the brand v3 mark ("grows from one machine", files from the project's brand folder) everywhere the product shows it: browser tab (`/uptimo-icon.svg` + `/uptimo-icon-32.png`), iPhone home screen (`/uptimo-icon-180.png`, new `apple-touch-icon` link), installed Desk and Floor apps (both manifests: 192, 512 and a maskable 512), push notifications (icon `/uptimo-icon-192.png`, badge `/uptimo-badge-96.png`, white mark on clear for Android's one-colour badge).
- New file names on purpose: browsers keep favicons in their own cache whatever Caddy's `no-cache` says. The old `/icon-192.png` and `/icon-512.png` are overwritten with the new mark too, so anything still pointing at them (sign-in card footer, approved wireframes, an installed app's cached manifest) shows the new logo. Wireframes were not edited (that would void approvals).
- C2PA metadata stripped from the copied icons (the favicon SVG was 8 KB of it; now 348 bytes).
- Pictures only: no layout, colour or size change. A company's own logo is untouched.

## Next

- After deploy, check the tab icon on Cosmos, demo and Resource. Installed phone apps pick up the new icon when Chrome next checks the manifest (can take up to a day on Android).
