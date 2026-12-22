# Handoff: report downloads (Monthly / Annual PDF and Excel)

**Updated:** 2026-12-22 · **By:** project thread "Fix report PDFs on the demo"

## What was wrong

- Bhaven: on the Reports tab the PDFs are not generated. The Monthly and Annual report heads drew Download PDF and
  "Export the whole data set (Excel)" as plain `<a href="/api/v1/reports/...">` links. The API only accepts a
  Bearer token (kernel/guard.ts), which a plain link never sends, so every press got 401 JSON. Same on Cosmos.
- Checked on the demo: GET /api/v1/reports/monthly.pdf without the token answers 401.

## Fix

- `monthly-report/report-head.tsx`: each download is a kit `Button` that calls `downloadFile` (token, blob, save)
  and shows "could not be downloaded" on failure. File names: Monthly_report.pdf, Annual_report.pdf, Uptimo_data.xlsx.
- Phone: the PDF goes through `desk/pdf.ts` `shareOrSavePdf` (share sheet on a phone, save on a computer), like the
  day report. Blob URLs are revoked a minute after the click (client.ts `downloadFile`, desk `save`). Not tried on a
  real iPhone.
- Other downloads checked (audit pack, why-why, spares, machine files, chat, ticket PDF, day report, machines Excel,
  audit CSV): all fetch with the token already.
- Test: `monthly-report/report-download.test.ts` (buttons, no bare API link; file names).

## Unverified

- The server-side Chromium render on the demo/Cosmos was not run here (needs a signed-in session); if a press now
  shows the failure line, the next suspect is the render itself (server logs, pdf.ts).
