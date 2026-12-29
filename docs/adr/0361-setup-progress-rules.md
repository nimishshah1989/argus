# 0361 — How setup progress is counted

Date: 29 Dec 2026 · Thread "Set up a company from one Excel". Nimish asked for a "profile complete" table, like a dating app's (80% complete, 90% complete), that shows what has been set up, what is left, and can be clicked.

## Decision

`GET /api/v1/setup/progress` (admin only) gives one line per list and an overall figure.

1. **Must-have lists** (`SETUP_MUST_STEPS`): Segments, Machines, Shifts, People, PM plans. Only these, together with the "Your company" answers, make up the overall percentage. Every other list (groups, floor words, PM checklists, services and any list added later) is shown with its own state and never holds go-live back.
2. **Machines and People** count against the totals the company gave on the "Your company" tab ("55 of 120, 45%"; the figure is rounded down, so it never reaches 100 early). With no total, the list has no percentage. It says "Say how many machines you have", and the overall figure counts it as 0. A number is never guessed.
3. **PM plans**: the share of machines in use that a full PM plan covers, through either their own plan or their machine type's. The types with no plan are named.
4. **Other lists**: done once they have at least one row. A list the company answered "No" for on the "Your company" tab shows as not kept and counts as done.
5. **Rows to fix**: for each list, the rows its latest load couldn't save. "Ready to go live" means the overall figure is 100 and no list has a row to fix.
6. The overall figure is the plain average of the company answers (100 once both totals are given, else 0) and the must-have lists' percentages.

## Consequences

- PM coverage is read through the plant module's published `pmPlanCoverage`, because `machine` and `pm_plan` belong to plant.
- The figures are worked out on each request from counts. A Cosmos-size plant is about 150 machines and 110 people, so this costs a few small queries.
