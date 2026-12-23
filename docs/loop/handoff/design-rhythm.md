# Handoff: one design rhythm for every page (23 Dec 2026)

- Ask (Nimish, 23 Dec 06:28 IST): oversized boxes and columns look ridiculous; one rhythm on every page; icons/colours that help; every look change must do a job in a factory.
- Audit: local demo company, ~80 pages crawled at 1440 px and 390 px, each page measured for boxes with mostly empty space, table columns over 1.8x their widest value, rows over 70 px, controls over 56 px. Findings and the ranked upgrade list: /mnt/project-files/design-rhythm/AUDIT.md.
- Built (CSS only, new kit sheet `apps/web/src/ui/v2/rhythm.css`, loaded by sheets.ts' glob): short non-first table columns hug their values; page tab rows fit their tabs and scroll on one line on a phone; the corner-day heat calendar caps cell width on a desk and fits a 390 px phone; phone tile sets two to a row.
- Before/after pictures: /mnt/project-files/design-rhythm/*.jpg. No sideways scroll at 390 px on Today, Monthly report, Breakdown log.
- Not checked: dark mode by eye, Gujarati, real phones, gallery visual baselines (CI).
