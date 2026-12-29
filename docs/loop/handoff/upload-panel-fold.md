# Handoff: upload panel folds behind "Upload from Excel"

- Goal: a Settings list shows its own rows first. The upload panel (Download template, Upload file, sample table, preview) opens on "Upload from Excel" and starts open only when the list is empty (setup progress count is 0).
- Done: `UploadPanel` in `apps/web/src/screens/v2/setup/Upload.tsx` folds its body; closed it stays mounted (`hidden`), so a chosen file is not lost. Company setup page (`TemplateActions`) unchanged. Gallery board-settings-order pins: "Download template" + file input replaced by "Upload from Excel" on list pages.
- Checked locally: typecheck, eslint, ui:check, gallery board-settings-order 6/6. Pictures in project files `uploads-panel/fold/`.
- Unverified: real Cosmos data; lists without a setup step count (pm-checklists, services) always start closed.
- Review fixes: the open panel is one card titled "Upload from Excel"; the kit DataTable draws no empty bar for a headed short table without chips; on Machines the "still recorded" note sits under the takeaway it explains, above the buttons.
- Blocked: nothing.
