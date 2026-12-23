# Handoff: Download buttons save the file (PR 1175)

## Done

- `shareOrSavePdf` (apps/web/src/screens/v2/desk/pdf.ts) shares only when `navigator.standalone === true` (iPhone/iPad home-screen app); everywhere else it saves.
- Day report sub line: "PDF · saved to your downloads".
- Test: apps/web/src/screens/v2/desk/pdf-download.test.ts.

## Unverified

- Real Mac Safari, iPhone (browser and installed app), Android.

## Next

- None for this change.
