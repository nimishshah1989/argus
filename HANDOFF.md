# HANDOFF

## Where this session stopped (23 Dec 2026, thread "Fix everything in Bhaven's review notes")

- Same PR 1199, second part: subtotal lines keep out of the table's scale (ADR 0324, seed plan/quarter-subtotal-seed; PR Plan-base moved to it): DataTable `subtotal(row)` prop (data-subtotal, shaded bold in quarters.css; excluded from looksOf/largest); PrintedDataTable marks QUARTER_LINE rows. Annual months Excel already carried the lines (checked by download).

- PR "Quarter columns beside their months; annual quarter lines" (this branch, ADR 0323, seed plan/annual-quarter-lines-seed): quarters.ts interleaves each Qn column after its last month (chips/meaning remapped), relabels old "Q1 Avg" to "Q1 avg of the months", new note wording. `withQuarterLines` (packages/shared/src/quarter-rows.ts) adds "Qn total" lines to the annual "Month by month" on the page (adapter) and the PDF (report-pdf pageHtml); sums for counts/hours, rates copied from "Quarter by quarter". engine-table TOTAL_ROW skips the lines in running share and cut; compact worst-months view filters them. Engine tables and answer keys unchanged. Bars and Excel: done in the follow-up PR (ADR 0324).
- PR 1195 (quarter averages, ADR 0322) merged b6a08603, live 23 Dec.

- PR "Quarter averages on month tables" (this branch, ADR 0322, seed plan/quarter-averages-seed): kit `withQuarters` (ui/v2/domain/quarters.ts) in PrintedDataTable adds Q1–Q4 + Year avg/month columns (class v2-summary) to month tables of counts/hours; rate, stock and old-software-quarter tables skipped. Checked: 270 quarter cells on A1/A4 against SQL, 0 mismatches. Follow-ups: rate tables from engine quarter totals, report PDFs, annual month rows, chart 'Show the numbers' tables.
- PR "Month charts start at the first month with data" (this branch, ADR 0321, seed plan/month-axis-seed): kit `fitMonths` (ui/chart/chart-months.ts) trims leading/trailing empty months and months before the reply's new `firstDay`; marks "(part)" / "(so far)"; live-frame provides MonthDaysContext; "Show the numbers" is the kit small ghost button. Report PDFs unchanged. PR 1190.
- PR 1186 (main green: e2e formatting, dashboards spec, Desk column heads, Compare tests) merged by Nimish 23 Dec 09:04Z.
- Quarter averages next: table list in /mnt/project-files/bhaven-review/quarter-averages-inventory-23dec.md.
- PR 1177 (Park for later off the menu, ADR 0320) merged by Nimish 23 Dec ~08:15Z.

- PR "Park for later off the menu" (this branch, ADR 0320, seed plan/park-off-the-menu-seed): the `park` section is `offMenu` (no menu entry, no search hit; `/analytics/park` still opens for admin and head). My dashboard is in the profile menu (account-sheet kind `dashboard`), Emergencies and the Data checklist are in Settings › Records and system (settings/View.tsx `linksOf`), Shift KPIs is the explorer row's last item, and the three ex-Park tabs are hidden tabs of Today (tab-level `roles` keeps the dashboard and checklist to admin and head).
- "Open tickets past their clock" (ParkedTickets) goes to the Desk's Open tab in the Desk thread's redesign PR; until then it is on the Park page.
- Quarterly averages: nothing was removed. They are in MTTR and MTBF › "as in the old software" › By cell or By age.

## Next

- After merge: live check on Cosmos and the demo (menu, profile menu, Settings › Records, explorer row).
- Then: month charts start at the first month with data and end at the last, part months are marked, and "Show the numbers" becomes a small button (coordinator, 23 Dec 07:11Z).
- Then: quarter averages in every month-by-month table as one shared feature (coordinator, 23 Dec 07:09Z).
